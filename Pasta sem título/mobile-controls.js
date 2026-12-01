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
  let aimOriginX = 0;
  let aimOriginY = 0;
  let lastStickX = 0;
  let lastStickY = 0;
  const aimHandle = document.createElement("i");
  aimHandle.className = "mobile-aim-stick";
  aimHandle.setAttribute("aria-hidden", "true");
  aimZone.append(aimHandle);
  const updateAimStick = (event) => {
    const maxTravel = 54;
    const dx = event.clientX - aimOriginX;
    const dy = event.clientY - aimOriginY;
    const distance = Math.hypot(dx, dy);
    const scale = distance > maxTravel ? maxTravel / distance : 1;
    const offsetX = dx * scale;
    const offsetY = dy * scale;
    aimHandle.style.transform = `translate(${offsetX}px, ${offsetY}px)`;
    const deltaX = offsetX - lastStickX;
    const deltaY = offsetY - lastStickY;
    lastStickX = offsetX;
    lastStickY = offsetY;
    if (Math.abs(deltaX) + Math.abs(deltaY) > 0.15) {
      emit("mobile:look", { x: deltaX, y: deltaY });
    }
  };
  aimZone.addEventListener("pointerdown", (event) => {
    if (aimPointer !== null) return;
    event.preventDefault();
    aimPointer = event.pointerId;
    aimOriginX = event.clientX;
    aimOriginY = event.clientY;
    lastStickX = 0;
    lastStickY = 0;
    aimHandle.style.transform = "translate(0px, 0px)";
    emit("mobile:aim", { active: true });
    emit("mobile:fire", { active: true });
    aimZone.setPointerCapture(event.pointerId);
  });
  aimZone.addEventListener("pointermove", (event) => {
    if (event.pointerId !== aimPointer) return;
    event.preventDefault();
    updateAimStick(event);
  });
  const releaseAim = (event) => {
    if (event.pointerId === aimPointer) {
      aimPointer = null;
      lastStickX = 0;
      lastStickY = 0;
      aimHandle.style.transform = "";
      emit("mobile:fire", { active: false });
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
