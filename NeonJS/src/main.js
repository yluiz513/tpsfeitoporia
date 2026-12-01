import * as THREE from 'three';
import './style.css';

const root = document.querySelector('#game');
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x8497a5);
scene.fog = new THREE.Fog(0x8497a5, 38, 150);
const camera = new THREE.PerspectiveCamera(68, innerWidth / innerHeight, 0.1, 220);
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.12;
root.appendChild(renderer.domElement);

scene.add(new THREE.HemisphereLight(0xdceeff, 0x424b55, 2.1));
const sun = new THREE.DirectionalLight(0xffe6c5, 2.7);
sun.position.set(-24, 35, 16); sun.castShadow = true;
sun.shadow.mapSize.set(1024, 1024);
sun.shadow.camera.left = sun.shadow.camera.bottom = -65;
sun.shadow.camera.right = sun.shadow.camera.top = 65;
scene.add(sun);

const mat = (color, roughness=.82, metalness=0) => new THREE.MeshStandardMaterial({color, roughness, metalness});
const ground = new THREE.Mesh(new THREE.PlaneGeometry(220,220), mat(0x58645f,.98));
ground.rotation.x = -Math.PI/2; ground.receiveShadow = true; scene.add(ground);
const grid = new THREE.GridHelper(220,110,0x87968b,0x748278); grid.position.y=.015; scene.add(grid);
function box(w,h,d,x,y,z,color,rough=.85){
 const m=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),mat(color,rough));
 m.position.set(x,y,z);m.castShadow=true;m.receiveShadow=true;scene.add(m);return m;
}
// Treino urbano: paredes, contêineres e coberturas para testar movimentação.
for(let i=0;i<5;i++){
 const x=(i-2)*13;
 box(8,3.5,1.1,x,1.75,-25,0x66737b);
 box(8,3.5,1.1,x,1.75,25,0x66737b);
 box(1.1,3.5,8,-32,1.75,x,0x59666d);
 box(1.1,3.5,8,32,1.75,x,0x59666d);
}
for(let i=0;i<4;i++){
 const x=(i%2?1:-1)*13, z=(i<2?-1:1)*10;
 box(7,2.7,3.4,x,1.35,z, i%2?0x526c72:0x6c7478);
 box(7.2,.12,3.6,x,2.78,z,0x263a43);
 for(let j=-2;j<=2;j++) box(.12,2.4,.12,x+j*1.25,1.2,z-1.78,0x344b53);
}
for(let i=0;i<8;i++){
 const x=(i%4-1.5)*8, z=-42-Math.floor(i/4)*9;
 box(4.8,2.8,1.2,x,1.4,z,0x727c7e);
 box(.18,3,.18,x-2.2,1.5,z-.68,0x303b43);
 box(.18,3,.18,x+2.2,1.5,z-.68,0x303b43);
}
for(let i=0;i<16;i++){
 const a=i*Math.PI/8, x=Math.cos(a)*88,z=Math.sin(a)*88;
 const trunk=new THREE.Mesh(new THREE.CylinderGeometry(.22,.32,2.2,7),mat(0x554638));trunk.position.set(x,1.1,z);trunk.castShadow=true;scene.add(trunk);
 const crown=new THREE.Mesh(new THREE.IcosahedronGeometry(1.5,1),mat(0x526d59));crown.position.set(x,2.8,z);crown.castShadow=true;scene.add(crown);
}

const player = new THREE.Group(); scene.add(player);
const dark=mat(0x202e38), vestMat=mat(0x53635a), fabric=mat(0x34434a), skin=mat(0x9a795e), gunMat=mat(0x171d22,.42,.55);
function part(geo, material, parent, x,y,z){const m=new THREE.Mesh(geo,material);m.position.set(x,y,z);m.castShadow=true;m.receiveShadow=true;parent.add(m);return m;}
part(new THREE.CapsuleGeometry(.31,.72,5,12),dark,player,0,1.02,0);
part(new THREE.BoxGeometry(.62,.57,.34),vestMat,player,0,1.1,-.015);
part(new THREE.SphereGeometry(.22,18,14),skin,player,0,1.72,0);
part(new THREE.SphereGeometry(.245,18,12,0,Math.PI*2,0,Math.PI*.55),dark,player,0,1.79,0);
for(const side of [-1,1]){
 part(new THREE.CapsuleGeometry(.12,.55,4,8),fabric,player,side*.39,1.12,0);
 part(new THREE.CapsuleGeometry(.14,.53,4,8),dark,player,side*.19,.38,0);
 part(new THREE.BoxGeometry(.22,.16,.42),dark,player,side*.19,.12,-.06);
}
const rifle=new THREE.Group();player.add(rifle);
part(new THREE.BoxGeometry(.16,.16,.86),gunMat,rifle,.36,1.08,-.48);
part(new THREE.BoxGeometry(.13,.28,.18),dark,rifle,.36,.91,-.3);
part(new THREE.CylinderGeometry(.035,.035,.48,8),gunMat,rifle,.36,1.09,-1.12).rotation.x=Math.PI/2;
part(new THREE.BoxGeometry(.12,.08,.22),dark,rifle,.36,1.2,-.53);

const targets=[];
for(let i=0;i<7;i++){
 const x=(i%4-1.5)*8, z=-13-Math.floor(i/4)*9;
 const g=new THREE.Group();g.position.set(x,0,z);scene.add(g);
 part(new THREE.CylinderGeometry(.11,.14,.9,10),dark,g,0,.5,0);
 const torso=part(new THREE.BoxGeometry(.65,.8,.32),mat(0x8b4940),g,0,1.25,0);
 part(new THREE.SphereGeometry(.23,12,10),skin,g,0,1.85,0);
 const target={group:g,torso,hp:100,active:true};targets.push(target);
}
const raycaster=new THREE.Raycaster();
const keys=new Set();
addEventListener('keydown',e=>{keys.add(e.code);if(e.code==='KeyR')reload();});
addEventListener('keyup',e=>keys.delete(e.code));
let yaw=0,pitch=-.12,locked=false,health=100,ammo=30,reserve=120,kills=0;
let firing=false,lastShot=0,reloading=false;
const hudHealth=document.querySelector('#health'), hudAmmo=document.querySelector('#ammo'), hudReserve=document.querySelector('#reserve'), hudKills=document.querySelector('#kills'), message=document.querySelector('#message');
function updateHud(){hudHealth.textContent=health;hudAmmo.textContent=ammo;hudReserve.textContent=reserve;hudKills.textContent=kills;}
function notify(t){message.textContent=t;message.classList.add('show');setTimeout(()=>message.classList.remove('show'),1300);}
function reload(){if(reloading||ammo===30||reserve<=0)return;reloading=true;notify('RECARREGANDO');setTimeout(()=>{const n=Math.min(30-ammo,reserve);ammo+=n;reserve-=n;reloading=false;updateHud();},1100);}
function shoot(){
 if(reloading||ammo<=0){if(ammo<=0)reload();return;}
 const now=performance.now();if(now-lastShot<125)return;lastShot=now;ammo--;updateHud();
 const origin=camera.position.clone();const dir=new THREE.Vector3();camera.getWorldDirection(dir);raycaster.set(origin,dir);
 const meshes=targets.filter(t=>t.active).map(t=>t.torso);
 const hit=raycaster.intersectObjects(meshes,false)[0];
 const end=hit?hit.point:origin.clone().addScaledVector(dir,75);
 const points=[origin,end], geo=new THREE.BufferGeometry().setFromPoints(points);
 const line=new THREE.Line(geo,new THREE.LineBasicMaterial({color:0x8eeaff,transparent:true,opacity:.9}));scene.add(line);
 setTimeout(()=>{scene.remove(line);geo.dispose();line.material.dispose();},65);
 if(hit){const t=targets.find(v=>v.torso===hit.object);if(t){t.hp-=34;t.torso.material=mat(0xc45b45);if(t.hp<=0){t.active=false;t.group.visible=false;kills++;updateHud();notify('ALVO ELIMINADO');}}}
}
renderer.domElement.addEventListener('click',()=>{if(innerWidth>760)renderer.domElement.requestPointerLock();});
document.addEventListener('pointerlockchange',()=>locked=document.pointerLockElement===renderer.domElement);
document.addEventListener('mousemove',e=>{if(!locked)return;yaw-=e.movementX*.0022;pitch-=e.movementY*.0018;pitch=THREE.MathUtils.clamp(pitch,-.7,.48);});
const joy=document.querySelector('#joystick'), knob=document.querySelector('#stick');
const lookJoy=document.querySelector('#lookJoystick'), lookKnob=document.querySelector('#lookStick');
let joyId=null,joyX=0,joyY=0,lookId=null,lastLookX=0,lastLookY=0;
joy.addEventListener('pointerdown',e=>{e.preventDefault();joyId=e.pointerId;joy.setPointerCapture(joyId);moveJoy(e);});
function moveJoy(e){const r=joy.getBoundingClientRect(),dx=e.clientX-(r.left+r.width/2),dy=e.clientY-(r.top+r.height/2),len=Math.hypot(dx,dy),s=Math.min(1,len/43);joyX=len?dx/len*s:0;joyY=len?dy/len*s:0;knob.style.transform=`translate(${joyX*35}px,${joyY*35}px)`;}
joy.addEventListener('pointermove',e=>{if(e.pointerId===joyId)moveJoy(e);});
function releaseJoy(e){if(e.pointerId===joyId){joyId=null;joyX=joyY=0;knob.style.transform='translate(0,0)';}}
joy.addEventListener('pointerup',releaseJoy);joy.addEventListener('pointercancel',releaseJoy);
lookJoy.addEventListener('pointerdown',e=>{e.preventDefault();lookId=e.pointerId;lookJoy.setPointerCapture(lookId);lastLookX=e.clientX;lastLookY=e.clientY;moveLookKnob(e);});
function moveLookKnob(e){const r=lookJoy.getBoundingClientRect(),dx=e.clientX-(r.left+r.width/2),dy=e.clientY-(r.top+r.height/2),len=Math.hypot(dx,dy),s=Math.min(1,len/48);lookKnob.style.transform=`translate(${(len?dx/len*s:0)*37}px,${(len?dy/len*s:0)*37}px)`;}
lookJoy.addEventListener('pointermove',e=>{if(e.pointerId!==lookId)return;const dx=e.clientX-lastLookX,dy=e.clientY-lastLookY;lastLookX=e.clientX;lastLookY=e.clientY;yaw-=dx*.0042;pitch=THREE.MathUtils.clamp(pitch-dy*.0032,-.7,.48);moveLookKnob(e);});
function endLook(e){if(e.pointerId===lookId){lookId=null;lookKnob.style.transform='translate(0,0)';}}
lookJoy.addEventListener('pointerup',endLook);lookJoy.addEventListener('pointercancel',endLook);
document.querySelector('#fire').addEventListener('pointerdown',e=>{e.preventDefault();firing=true;shoot();});
for(const ev of ['pointerup','pointercancel','pointerleave'])document.querySelector('#fire').addEventListener(ev,()=>firing=false);
document.querySelector('#reload').addEventListener('pointerdown',e=>{e.preventDefault();reload();});
const clock=new THREE.Clock(), forward=new THREE.Vector3(), right=new THREE.Vector3(), move=new THREE.Vector3(), up=new THREE.Vector3(0,1,0);
function animate(){
 requestAnimationFrame(animate);const dt=Math.min(clock.getDelta(),.04);
 forward.set(-Math.sin(yaw),0,-Math.cos(yaw));right.set(Math.cos(yaw),0,-Math.sin(yaw));move.set(0,0,0);
 if(keys.has('KeyW'))move.add(forward);if(keys.has('KeyS'))move.sub(forward);if(keys.has('KeyD'))move.add(right);if(keys.has('KeyA'))move.sub(right);
 move.addScaledVector(forward,-joyY).addScaledVector(right,joyX);
 if(move.lengthSq()>0){move.normalize();player.position.addScaledVector(move,dt*(keys.has('ShiftLeft')?8:5));}
 player.position.x=THREE.MathUtils.clamp(player.position.x,-29,29);player.position.z=THREE.MathUtils.clamp(player.position.z,-29,29);
 player.rotation.y=yaw;
 const target=player.position.clone().add(new THREE.Vector3(0,1.45,0));
 const offset=new THREE.Vector3(0,2.15,5.6).applyAxisAngle(up,yaw);
 camera.position.lerp(target.clone().add(offset),1-Math.exp(-9*dt));
 camera.lookAt(target.clone().add(forward.clone().multiplyScalar(2)).add(new THREE.Vector3(0,pitch*3,0)));
 if(firing)shoot();
 renderer.render(scene,camera);
}
updateHud();animate();
addEventListener('resize',()=>{camera.aspect=innerWidth/innerHeight;camera.updateProjectionMatrix();renderer.setSize(innerWidth,innerHeight);renderer.setPixelRatio(Math.min(devicePixelRatio,1.5));});
