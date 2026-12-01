const MOBILE_MODE = new URLSearchParams(location.search).get("mobile") === "1";

if (MOBILE_MODE) {
  document.documentElement.classList.add("mobile-mode");
  const stylesheet = document.createElement("link");
  stylesheet.rel = "stylesheet";
  stylesheet.href = "mobile.css";
  document.head.append(stylesheet);

  const controls = document.querySelector("#mobile-touch-controls");
  const joystick = document.querySelector("#mobile-joystick");
  const joystickHandle = document.querySelector("#mobile-joystick-handle");
  const aimZone = document.querySelector("#mobile-aim-zone");
  controls.hidden = false;

  const emit = (name, detail) => window.dispatchEvent(new CustomEvent(name, { detail }));

  let movementPointer = null;
  const updateMovement = (event) => {
    const bounds = joystick.getBoundingClientRect();
    const maxTravel = bounds.width * 0.32;
    const dx = event.clientX - (bounds.left + bounds.width / 2);
    const dy = event.clientY - (bounds.top + bounds.height / 2);
    const distance = Math.hypot(dx, dy);
    const scale = distance > maxTravel ? maxTravel / distance : 1;
    const offsetX = dx * scale;
    const offsetY = dy * scale;
    let x = offsetX / maxTravel;
    let z = -offsetY / maxTravel;
    if (Math.hypot(x, z) < 0.12) x = z = 0;
    joystickHandle.style.transform = `translate(${offsetX}px, ${offsetY}px)`;
    emit("mobile:move", { x, z });
  };
  const releaseMovement = (event) => {
    if (event.pointerId !== movementPointer) return;
    movementPointer = null;
    joystickHandle.style.transform = "";
    emit("mobile:move", { x: 0, z: 0 });
  };
  joystick.addEventListener("pointerdown", (event) => {
    if (movementPointer !== null) return;
    event.preventDefault();
    movementPointer = event.pointerId;
    joystick.setPointerCapture(event.pointerId);
    updateMovement(event);
  });
  joystick.addEventListener("pointermove", (event) => {
    if (event.pointerId === movementPointer) updateMovement(event);
  });
  joystick.addEventListener("pointerup", releaseMovement);
  joystick.addEventListener("pointercancel", releaseMovement);
  joystick.addEventListener("lostpointercapture", releaseMovement);

  let aimPointer = null;
  let lastAimX = 0;
  let lastAimY = 0;
  aimZone.addEventListener("pointerdown", (event) => {
    if (aimPointer !== null) return;
    event.preventDefault();
    aimPointer = event.pointerId;
    emit("mobile:aim", { active: true });
    lastAimX = event.clientX;
    lastAimY = event.clientY;
    aimZone.setPointerCapture(event.pointerId);
  });
  aimZone.addEventListener("pointermove", (event) => {
    if (event.pointerId !== aimPointer) return;
    event.preventDefault();
    const x = event.clientX - lastAimX;
    const y = event.clientY - lastAimY;
    lastAimX = event.clientX;
    lastAimY = event.clientY;
    emit("mobile:look", { x, y });
  });
  const releaseAim = (event) => {
    if (event.pointerId === aimPointer) {
      aimPointer = null;
      emit("mobile:aim", { active: false });
    }
  };
  aimZone.addEventListener("pointerup", releaseAim);
  aimZone.addEventListener("pointercancel", releaseAim);
  aimZone.addEventListener("lostpointercapture", releaseAim);

  controls.querySelectorAll("[data-mobile-action]").forEach((button) => {
    button.addEventListener("click", (event) => {
      event.preventDefault();
      emit("mobile:action", { action: button.dataset.mobileAction });
    });
  });
}
