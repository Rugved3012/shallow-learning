/** How long one picture takes, on this computer's graphics: node tests/speed.mjs */
import { open, wait } from "./edge.mjs";
for (const [w, h, s] of [[1920, 1080, 1], [1440, 900, 2], [390, 844, 2]]) {
  const e = await open("http://localhost:5199/", { width: w, height: h }); await e.until("!!window.tank?.run", 30); await wait(400);
  console.log(w, h, "x", s, await e.js(`window.requestAnimationFrame=()=>0; const gl=document.getElementById("tank").getContext("webgl2"), x=gl.getExtension("WEBGL_debug_renderer_info"), px=new Uint8Array(4), sync=()=>gl.readPixels(0,0,1,1,gl.RGBA,gl.UNSIGNED_BYTE,px);
  tank.someone(3); tank.run(1.5); sync(); const time=(n,f)=>{const a=performance.now(); for(let k=0;k<n;k++) f(k); sync(); return ((performance.now()-a)/n).toFixed(1)}; const pic=time(40,(k)=>tank.look.draw(k/60,${s})), both=time(40,()=>tank.run(1/60)), press=time(20,(k)=>{tank.look.floor(tank.floor);tank.look.draw(k/60,${s})});
  return "picture "+pic+" ms, with the waves "+both+" ms, while pressing "+press+" ms on "+(x?gl.getParameter(x.UNMASKED_RENDERER_WEBGL):"?")`)); await e.close(); await wait(500);
}
