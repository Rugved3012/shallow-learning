"""The water. Linear shallow-water waves over an uneven floor, on a grid, one step at a time:

    (1 + d) new = 2 now - (1 - d) old + div(h grad now)

`now` is the height of the surface, h the depth of the water (in this model waves are faster where it is deeper) and d a shore that
swallows waves at the edge. A digit is a bump that is let go from rest (at rest half a step before the first one). Ten lamps float at
the far side. How much a lamp is shaken is the height of the water under it, squared and added up over all steps. The lamp with the
largest sum is the answer. h is the only thing the pond learned.

It is an ideal pond: long, low waves without friction, wind or surface tension.

`shake` is the plain version and the reference. `Shake` gives the same numbers with kernels of our own on an NVIDIA card, with the
gradient worked out by hand: waves run backwards in time over the same floor (the adjoint method), so training is fast enough.
"""
import os

import torch
import torch.nn.functional as F

H, W, STEPS = 160, 128, 420             # rows (0 is the far side), columns, steps in time
SHALLOW, DEEP = 0.03, 0.46              # above 0.5 the sum on this grid would blow up
SHORE = 10                              # cells of shore on every side
LAMP_ROW, LAMP_SIZE = 20, 7
LAMPS = [14 + 11 * k for k in range(10)]  # left edge of each lamp, digit 0 on the left
RING = (98, 43, 42)                     # top row, left column and size of the place where you draw


def shore(device="cpu", scale=1):
    h, w = H * scale, W * scale
    i, j = torch.arange(h, device=device)[:, None], torch.arange(w, device=device)[None]
    edge = torch.minimum(torch.minimum(i, h - 1 - i).expand(h, w), torch.minimum(j, w - 1 - j).expand(h, w)).float() / scale
    return 0.25 * ((SHORE - edge).clamp(min=0) / SHORE) ** 2 / scale


def lamps(device="cpu", scale=1):
    s = torch.zeros(10, H * scale, W * scale, device=device)
    for k, left in enumerate(LAMPS):
        s[k, LAMP_ROW * scale:(LAMP_ROW + LAMP_SIZE) * scale, left * scale:(left + LAMP_SIZE) * scale] = 1 / (LAMP_SIZE * scale) ** 2
    return s


def faces(h):
    """Depth between neighbouring cells."""
    return (h[:, 1:] + h[:, :-1]) / 2, (h[1:] + h[:-1]) / 2


def shake(u, h, steps=STEPS, scale=1, film=None):
    """How much each lamp is shaken by each of the bumps u. Plain PyTorch, works everywhere."""
    hx, hy = faces(h); d, s = shore(u.device, scale), lamps(u.device, scale)
    old, now, e = u, u, 0
    for _ in range(steps):
        fx, fy = hx * (now[:, :, 1:] - now[:, :, :-1]), hy * (now[:, 1:] - now[:, :-1])
        push = F.pad(fx, (0, 1)) - F.pad(fx, (1, 0)) + F.pad(fy, (0, 0, 0, 1)) - F.pad(fy, (0, 0, 1, 0))
        old, now = now, (2 * now - (1 - d) * old + push) / (1 + d)
        e = e + torch.einsum("bhw,khw->bk", now * now, s)
        if film is not None:
            film.append(now.detach().cpu())
    return e / scale


CODE = """
#define AT(b,i,j) ((b)*H*W+(i)*W+(j))
typedef unsigned short pack;                       // the upper half of a float: enough for a gradient, half the memory
__device__ inline pack small(float x){ union{float f; unsigned u;} v; v.f=x; return (pack)((v.u+0x8000u)>>16); }
__device__ inline float full(pack x){ union{float f; unsigned u;} v; v.u=((unsigned)x)<<16; return v.f; }
__device__ inline float spread(const float* u,const float* hx,const float* hy,long b,int i,int j,float c){
  float r=0;
  if(j+1<W) r+=hx[i*(W-1)+j]*(u[AT(b,i,j+1)]-c);
  if(j>0)   r+=hx[i*(W-1)+j-1]*(u[AT(b,i,j-1)]-c);
  if(i+1<H) r+=hy[i*W+j]*(u[AT(b,i+1,j)]-c);
  if(i>0)   r+=hy[(i-1)*W+j]*(u[AT(b,i-1,j)]-c);
  return r; }
extern "C" __global__ void ahead(const float* now,float* old,const float* hx,const float* hy,const float* d,pack* keep,int n,int save){
  long q=(long)blockIdx.x*blockDim.x+threadIdx.x; if(q>=n) return;
  long b=q/(H*W); int c=(int)(q%(H*W)),i=c/W,j=c%W; float u=now[q];
  if(save) keep[q]=small(u);
  old[q]=(2*u-(1-d[c])*old[q]+spread(now,hx,hy,b,i,j,u))/(1+d[c]); }
extern "C" __global__ void back(const float* l1,float* l2,const float* hx,const float* hy,const float* d,const pack* u,const float* g,const int* which,int n){
  long q=(long)blockIdx.x*blockDim.x+threadIdx.x; if(q>=n) return;
  long b=q/(H*W); int c=(int)(q%(H*W)),i=c/W,j=c%W; float l=l1[q],r=2*l-(1-d[c])*l2[q]+spread(l1,hx,hy,b,i,j,l);
  if(which[c]>=0) r+=2*full(u[q])*g[b*10+which[c]];
  l2[q]=r/(1+d[c]); }
extern "C" __global__ void learn(const float* l,const pack* u,float* gx,float* gy,int m){
  long c=(long)blockIdx.x*blockDim.x+threadIdx.x; if(c>=H*W) return; int i=c/W,j=c%W; float x=0,y=0;
  for(long b=0;b<m;b++){ long q=b*H*W+c; float lc=l[q],uc=full(u[q]);
    if(j+1<W) x-=(l[q+1]-lc)*(full(u[q+1])-uc);
    if(i+1<H) y-=(l[q+W]-lc)*(full(u[q+W])-uc); }
  if(j+1<W) gx[i*(W-1)+j]+=x;
  if(i+1<H) gy[c]+=y; }
"""


class Fast:
    """Kernels are built once, on first use."""
    built = None

    @classmethod
    def get(cls):
        if cls.built is None:
            os.environ.setdefault("CUDA_HOME", os.path.dirname(torch.__file__))  # only used as a place to look for headers, and we need none
            code = f"#define H {H}\n#define W {W}\n" + CODE
            cls.built = {k: torch.cuda._compile_kernel(code, k) for k in ("ahead", "back", "learn")}
        return cls.built


def start(kernel, threads, group, *args):
    kernel(grid=((threads + group - 1) // group, 1, 1), block=(group, 1, 1), args=list(args))


class Shake(torch.autograd.Function):
    """The same as `shake`, for training."""

    @staticmethod
    def forward(ctx, u, h, steps):
        k, n = Fast.get(), u.numel(); hx, hy = (f.contiguous() for f in faces(h)); d = shore(u.device).contiguous()
        need = ctx.needs_input_grad[1]
        keep = torch.empty((steps + 1 if need else 1, *u.shape), dtype=torch.uint16, device=u.device)
        now, old, e = u.clone().contiguous(), u.clone().contiguous(), 0
        top, low = LAMP_ROW, LAMP_ROW + LAMP_SIZE
        for t in range(steps):
            start(k["ahead"], n, 256, now, old, hx, hy, d, keep[t if need else 0], n, int(need))
            now, old = old, now
            strip = now[:, top:low].square().sum(1)
            e = e + strip
        if need:
            keep[steps] = (now.view(torch.int32).to(torch.int64).bitwise_and(0xFFFFFFFF).add(0x8000).bitwise_right_shift(16)).to(torch.uint16)
        e = torch.stack([e[:, a:a + LAMP_SIZE].sum(1) for a in LAMPS], 1) / LAMP_SIZE ** 2
        ctx.keep, ctx.steps, ctx.floor = keep, steps, (hx, hy, d)
        return e

    @staticmethod
    def backward(ctx, g):
        k, keep = Fast.get(), ctx.keep; hx, hy, d = ctx.floor; b = keep.shape[1]; n = b * H * W
        which = torch.full((H, W), -1, dtype=torch.int32, device=g.device)
        for q, a in enumerate(LAMPS):
            which[LAMP_ROW:LAMP_ROW + LAMP_SIZE, a:a + LAMP_SIZE] = q
        g = (g / LAMP_SIZE ** 2).contiguous(); l1, l2 = torch.zeros(b, H, W, device=g.device), torch.zeros(b, H, W, device=g.device)
        gx, gy = torch.zeros_like(hx), torch.zeros_like(hy)
        for t in range(ctx.steps, 0, -1):
            start(k["back"], n, 256, l1, l2, hx, hy, d, keep[t], g, which, n); l1, l2 = l2, l1
            start(k["learn"], H * W, 64, l1, keep[t - 1], gx, gy, b)
        gh = torch.zeros(H, W, device=g.device)
        gh[:, 1:] += gx / 2; gh[:, :-1] += gx / 2; gh[1:] += gy / 2; gh[:-1] += gy / 2
        ctx.keep = None
        return None, gh, None


def lay(images, device="cpu", blur=1.2, shift=None, scale=1):
    """Lay 28 x 28 drawings on the water inside the ring. A little blur, because water has no sharp edges.
    shift = (rows, columns, turn in radians, size) for each drawing moves them a little, for training."""
    x = torch.as_tensor(images, dtype=torch.float32, device=device)[:, None]; top, left, size = (v * scale for v in RING)
    if shift is None:
        x = F.interpolate(x, size=(size, size), mode="bilinear", align_corners=False)
    else:
        dy, dx, a, z = shift; c, s = torch.cos(a) / z, torch.sin(a) / z
        grid = F.affine_grid(torch.stack([torch.stack([c, -s, dx], -1), torch.stack([s, c, dy], -1)], 1), (len(x), 1, size, size), align_corners=False)
        x = F.grid_sample(x, grid, align_corners=False)
    x = F.pad(x, (left, W * scale - left - size, top, H * scale - top - size))
    if blur:
        r = int(4 * scale); t = torch.arange(-r, r + 1, device=device).float(); g = torch.exp(-(t / (blur * scale)) ** 2 / 2); g = g / g.sum()
        x = F.conv2d(F.conv2d(x, g[None, None, None], padding=(0, r)), g[None, None, :, None], padding=(r, 0))
    return x[:, 0]
