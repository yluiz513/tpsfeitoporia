import * as THREE from 'three';
import './style.css';

const root = document.querySelector('#game');
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x8798a6);
scene.fog = new THREE.Fog(0x8798a6, 28, 105);

const camera = new THREE.PerspectiveCamera(70, innerWidth / innerHeight, 0.1, 180);
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.6));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
root.appendChild(renderer.domElement);

scene.add(new THREE.HemisphereLight(0xdceeff, 0x424b55, 2.0));
const sun = new THREE.DirectionalLight(0xfff1dc, 2.4);
sun.position.set(-12, 24, 10); sun.castShadow = true; sun.shadow.mapSize.set(1024,1024); scene.add(sun);

const ground = new THREE.Mesh(new THREE.PlaneGeometry(180,180), new THREE.MeshStandardMaterial({color:0x59645f, roughness:0.96}));
ground.rotation.x = -Math.PI/2; ground.receiveShadow = true; scene.add(ground);
const grid = new THREE.GridHelper(180,90,0x8a9b91,0x77867d); grid.position.y=.012; scene.add(grid);

// Temporary greybox training yard: final environment and GLB assets come next.
function box(w,h,d,x,y,z,color){const m=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),new THREE.MeshStandardMaterial({color,roughness:.82}));m.position.set(x,y,z);m.castShadow=true;m.receiveShadow=true;scene.add(m);return m;}
for(let i=0;i<12;i++){const x=(i%4-1.5)*9,z=(Math.floor(i/4)-1)*10;box(4,2.8,1.2,x,1.4,z-15,0x68747b);box(.25,3,.25,x-1.65,1.5,z-15,0x303b43);}
box(34,.35,1,0,.18,-23,0x343e45); box(1,4,1,-17,2,-23,0x303b43); box(1,4,1,17,2,-23,0x303b43);

const player = new THREE.Group(); scene.add(player);
const bodyMat = new THREE.MeshStandardMaterial({color:0x283744,roughness:.8});
const vestMat = new THREE.MeshStandardMaterial({color:0x4c5a50,roughness:.9});
const body = new THREE.Mesh(new THREE.CapsuleGeometry(.38,.75,5,10),bodyMat); body.position.y=1.05; body.castShadow=true; player.add(body);
const vest = new THREE.Mesh(new THREE.BoxGeometry(.68,.58,.38),vestMat); vest.position.set(0,1.12,0); vest.castShadow=true; player.add(vest);
const head = new THREE.Mesh(new THREE.SphereGeometry(.23,16,12),new THREE.MeshStandardMaterial({color:0x9a795e})); head.position.y=1.75; head.castShadow=true; player.add(head);
const helmet = new THREE.Mesh(new THREE.SphereGeometry(.25,16,10,0,Math.PI*2,0,Math.PI*.55),new THREE.MeshStandardMaterial({color:0x303d36})); helmet.position.y=1.82; player.add(helmet);

const keys = new Set(); addEventListener('keydown',e=>keys.add(e.code)); addEventListener('keyup',e=>keys.delete(e.code));
let yaw=0,pitch=-.12,locked=false;
renderer.domElement.addEventListener('click',()=>renderer.domElement.requestPointerLock());
document.addEventListener('pointerlockchange',()=>locked=document.pointerLockElement===renderer.domElement);
document.addEventListener('mousemove',e=>{if(!locked)return;yaw-=e.movementX*.0022;pitch-=e.movementY*.0018;pitch=THREE.MathUtils.clamp(pitch,-.65,.45);});
const clock=new THREE.Clock();
function animate(){requestAnimationFrame(animate);const dt=Math.min(clock.getDelta(),.04);const forward=new THREE.Vector3(-Math.sin(yaw),0,-Math.cos(yaw));const right=new THREE.Vector3(Math.cos(yaw),0,-Math.sin(yaw));const move=new THREE.Vector3();if(keys.has('KeyW'))move.add(forward);if(keys.has('KeyS'))move.sub(forward);if(keys.has('KeyD'))move.add(right);if(keys.has('KeyA'))move.sub(right);if(move.lengthSq()>0){move.normalize();player.position.addScaledVector(move,dt*(keys.has('ShiftLeft')?8:5));}player.rotation.y=yaw;
const target=player.position.clone().add(new THREE.Vector3(0,1.45,0));const offset=new THREE.Vector3(0,2.1,5.2).applyAxisAngle(new THREE.Vector3(0,1,0),yaw);camera.position.lerp(target.clone().add(offset),1-Math.exp(-10*dt));camera.lookAt(target.clone().add(forward.clone().multiplyScalar(2)).add(new THREE.Vector3(0,pitch*3,0)));renderer.render(scene,camera);}
animate();
addEventListener('resize',()=>{camera.aspect=innerWidth/innerHeight;camera.updateProjectionMatrix();renderer.setSize(innerWidth,innerHeight);});
