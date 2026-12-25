import pytest
import torch

from pond import water


def bumps(n=3, device="cpu"):
    torch.manual_seed(0)
    return water.lay(torch.rand(n, 28, 28) * (torch.rand(n, 28, 28) > 0.7), device)


def floor(device="cpu"):
    torch.manual_seed(1)
    return (water.SHALLOW + (water.DEEP - water.SHALLOW) * torch.rand(water.H, water.W)).to(device)


def test_waves_die_out_and_never_blow_up():
    film = []
    water.shake(bumps(), floor(), film=film)
    assert film[-1].abs().max() < film[0].abs().max()


def test_twice_the_wave_shakes_four_times_as_much():
    u, h = bumps(), floor()
    assert torch.allclose(water.shake(2 * u, h), 4 * water.shake(u, h), rtol=1e-3)


def test_each_lamp_weighs_the_same():
    assert water.lamps().sum((1, 2)).allclose(torch.ones(10))


@pytest.mark.skipif(not torch.cuda.is_available(), reason="needs an NVIDIA card")
def test_fast_water_is_the_same_water():
    u, h = bumps(4, "cuda"), floor("cuda"); y = torch.tensor([1, 5, 9, 0], device="cuda"); out = []
    for f in (lambda u, h: water.shake(u, h, 300), lambda u, h: water.Shake.apply(u, h, 300)):
        p = h.clone().requires_grad_(); e = f(u, p)
        torch.nn.functional.cross_entropy(3 * e.log(), y).backward(); out.append((e.detach(), p.grad))
    assert torch.allclose(out[0][0], out[1][0], rtol=2e-3)
    assert torch.nn.functional.cosine_similarity(out[0][1].flatten(), out[1][1].flatten(), 0) > 0.999
    assert abs(out[1][1].norm() / out[0][1].norm() - 1) < 0.01
