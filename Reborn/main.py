from direct.showbase.ShowBase import ShowBase
from direct.task import Task
from direct.gui.OnscreenText import OnscreenText
from panda3d.core import (
    AmbientLight, DirectionalLight, Vec3, Vec4, WindowProperties,
    Fog, TextNode
)
from pathlib import Path
import math

import simplepbr
from characters import (
    load_character, available_characters, DEFAULT_CHARACTER,
    find_character_file
)


class OperationNeon(ShowBase):
    def __init__(self):
        super().__init__()
        self.disableMouse()
        props = WindowProperties()
        props.setSize(1280, 720)
        props.setTitle("OPERATION NEON | REBORN")
        props.setCursorHidden(True)
        self.win.requestProperties(props)
        simplepbr.init()
        self.setBackgroundColor(0.035, 0.055, 0.085, 1)

        self._setup_lighting()
        self._build_environment()
        self._setup_player()
        self._setup_controls()
        self._setup_hud()

        self.camera_yaw = 0.0
        self.camera_pitch = 12.0
        self.camera_distance = 7.0
        self.first_person = False
        self.mouse_sensitivity = 0.16
        self.mouse_locked = True
        self._center_mouse()

        self.taskMgr.add(self.update, "operation-neon-update")

    def _setup_lighting(self):
        ambient = AmbientLight("ambient")
        ambient.setColor(Vec4(0.58, 0.64, 0.74, 1))
        self.render.setLight(self.render.attachNewNode(ambient))

        sun = DirectionalLight("sun")
        sun.setColor(Vec4(1.0, 0.91, 0.78, 1))
        sun_np = self.render.attachNewNode(sun)
        sun_np.setHpr(-28, -48, 0)
        self.render.setLight(sun_np)

        fog = Fog("distance-fog")
        fog.setColor(0.035, 0.055, 0.085)
        fog.setExpDensity(0.006)
        self.render.setFog(fog)

    def _make_box(self, name, pos, scale, color):
        node = self.loader.loadModel("models/box")
        node.setName(name)
        node.reparentTo(self.render)
        node.setPos(*pos)
        node.setScale(*scale)
        node.setColor(*color)
        node.setTextureOff(1)
        node.setTwoSided(True)
        return node

    def _build_environment(self):
        # A proper training block instead of the old weapon showroom.
        self._make_box("terrain", (0, 0, -0.35), (90, 90, 0.35), (0.105, 0.13, 0.15, 1))
        self._make_box("combat-lane", (0, 5, 0.015), (5.5, 34, 0.025), (0.16, 0.18, 0.19, 1))

        # Concrete cover and low walls create readable depth in the scene.
        for x, y, sx, sy, sz in [
            (-8, 5, 2.2, 2.0, 1.25), (8, 10, 2.0, 2.5, 1.5),
            (-6, 19, 3.0, 1.2, 1.0), (6, 25, 2.5, 1.5, 1.4),
            (-12, -5, 1.4, 3.0, 1.7), (12, 0, 1.4, 3.0, 1.7),
            (-3, 31, 2.0, 2.0, 1.0), (4, 39, 2.0, 2.0, 1.0),
        ]:
            self._make_box("cover", (x, y, sz), (sx, sy, sz), (0.22, 0.25, 0.27, 1))

        # Industrial structures on both sides of the training lane.
        for x in (-22, 22):
            self._make_box("hangar", (x, 22, 4), (7, 15, 4), (0.12, 0.16, 0.20, 1))
            self._make_box("hangar-roof", (x, 22, 8.1), (7.3, 15.3, 0.25), (0.20, 0.25, 0.29, 1))
            for y in (12, 22, 32):
                self._make_box("hangar-panel", (x - (1 if x > 0 else -1) * 7.05, y, 4), (0.12, 0.22, 3.5), (0.25, 0.34, 0.39, 1))

        # Lane markings.
        for y in range(-20, 61, 8):
            self._make_box("lane-mark", (0, y, 0.045), (0.055, 1.7, 0.018), (0.78, 0.68, 0.38, 1))

    def _setup_player(self):
        self.player = self.render.attachNewNode("player-root")
        self.player.setPos(0, -7, 0)
        self.character_model = load_character(self.loader, self.player, DEFAULT_CHARACTER)

        if self.character_model is None:
            self.character_model = self._build_fallback_soldier(self.player)
            self.character_status = "MODELO GLB NÃO CARREGOU — boneco provisório ativo"
        else:
            self.character_status = f"{DEFAULT_CHARACTER} carregado"

        # A small ground marker makes the player's position easy to read.
        self.player_marker = self.loader.loadModel("models/misc/sphere")
        self.player_marker.reparentTo(self.render)
        self.player_marker.setScale(0.85, 0.85, 0.025)
        self.player_marker.setPos(self.player.getX(), self.player.getY(), 0.035)
        self.player_marker.setColor(0.15, 0.72, 0.95, 0.8)
        self.player_marker.setTransparency(True)

    def _build_fallback_soldier(self, parent):
        # Always show a visible placeholder if an imported GLB is missing.
        root = parent.attachNewNode("fallback-soldier")
        parts = [
            ("torso", (0, 0, 1.05), (0.34, 0.22, 0.48), (0.16, 0.22, 0.19, 1)),
            ("vest", (0, -0.015, 1.12), (0.36, 0.235, 0.31), (0.24, 0.29, 0.25, 1)),
            ("head", (0, 0, 1.72), (0.19, 0.19, 0.23), (0.55, 0.40, 0.30, 1)),
            ("helmet", (0, 0, 1.91), (0.22, 0.22, 0.12), (0.12, 0.18, 0.16, 1)),
            ("left-leg", (-0.16, 0, 0.42), (0.13, 0.16, 0.43), (0.10, 0.13, 0.14, 1)),
            ("right-leg", (0.16, 0, 0.42), (0.13, 0.16, 0.43), (0.10, 0.13, 0.14, 1)),
            ("left-arm", (-0.43, 0, 1.13), (0.13, 0.15, 0.38), (0.18, 0.24, 0.21, 1)),
            ("right-arm", (0.43, 0, 1.13), (0.13, 0.15, 0.38), (0.18, 0.24, 0.21, 1)),
        ]
        for name, pos, scale, color in parts:
            part = self.loader.loadModel("models/box" if name not in ("head", "helmet") else "models/misc/sphere")
            part.setName(name)
            part.reparentTo(root)
            part.setPos(*pos)
            part.setScale(*scale)
            part.setColor(*color)
            part.setTextureOff(1)
        return root

    def _setup_controls(self):
        self.keys = {key: False for key in ("w", "a", "s", "d", "shift")}
        for key in ("w", "a", "s", "d"):
            self.accept(key, self.set_key, [key, True])
            self.accept(key + "-up", self.set_key, [key, False])
        self.accept("shift", self.set_key, ["shift", True])
        self.accept("shift-up", self.set_key, ["shift", False])
        self.accept("v", self.toggle_camera_mode)
        self.accept("escape", self.userExit)
        self.accept("wheel_up", self.zoom_camera, [-0.6])
        self.accept("wheel_down", self.zoom_camera, [0.6])
        self.accept("mouse1", self._lock_mouse)

    def _setup_hud(self):
        self.hud = OnscreenText(
            text="OPERATION NEON  |  WASD mover  |  MOUSE mirar  |  SHIFT correr  |  V alternar câmera  |  ESC sair",
            pos=(-1.30, 0.94), scale=0.034, fg=(0.78, 0.90, 1, 1),
            align=TextNode.ALeft, mayChange=True
        )
        self.status_hud = OnscreenText(
            text=self.character_status,
            pos=(-1.30, -0.94), scale=0.032, fg=(0.55, 0.88, 0.72, 1),
            align=TextNode.ALeft, mayChange=True
        )
        self.crosshair = OnscreenText(
            text="+", pos=(0, -0.015), scale=0.055,
            fg=(0.88, 0.95, 1, 0.9), align=TextNode.ACenter
        )
        self.mode_hud = OnscreenText(
            text="CÂMERA: TERCEIRA PESSOA",
            pos=(1.28, 0.94), scale=0.032, fg=(0.35, 0.78, 1, 1),
            align=TextNode.ARight, mayChange=True
        )

    def set_key(self, key, down):
        self.keys[key] = down

    def _lock_mouse(self):
        self.mouse_locked = True
        self._center_mouse()

    def _center_mouse(self):
        if self.win:
            props = WindowProperties()
            props.setCursorHidden(True)
            self.win.requestProperties(props)
            self.win.movePointer(0, self.win.getXSize() // 2, self.win.getYSize() // 2)

    def zoom_camera(self, amount):
        self.camera_distance = max(3.2, min(11.0, self.camera_distance + amount))

    def toggle_camera_mode(self):
        self.first_person = not self.first_person
        if self.first_person:
            self.camera_distance = 0.05
            self.mode_hud.setText("CÂMERA: PRIMEIRA PESSOA")
        else:
            self.camera_distance = 7.0
            self.mode_hud.setText("CÂMERA: TERCEIRA PESSOA")

    def _update_mouse_look(self):
        if not self.mouse_locked or not self.win or not self.win.hasPointer(0):
            return
        pointer = self.win.getPointer(0)
        cx, cy = self.win.getXSize() // 2, self.win.getYSize() // 2
        dx, dy = pointer.getX() - cx, pointer.getY() - cy
        if dx or dy:
            self.camera_yaw -= dx * self.mouse_sensitivity
            self.camera_pitch = max(-18.0, min(48.0, self.camera_pitch + dy * self.mouse_sensitivity))
            self.win.movePointer(0, cx, cy)

    def _update_camera(self):
        target = self.player.getPos() + Vec3(0, 0, 1.45)
        if self.first_person:
            self.camera.setPos(target + Vec3(0, 0, 0.16))
            self.camera.setHpr(self.camera_yaw, self.camera_pitch, 0)
            return

        yaw = math.radians(self.camera_yaw)
        pitch = math.radians(self.camera_pitch)
        horizontal = self.camera_distance * math.cos(pitch)
        offset = Vec3(
            math.sin(yaw) * horizontal,
            -math.cos(yaw) * horizontal,
            self.camera_distance * math.sin(pitch) + 0.5
        )
        self.camera.setPos(target + offset)
        self.camera.lookAt(target)

    def update(self, task):
        dt = min(globalClock.getDt(), 0.05)
        self._update_mouse_look()

        forward = Vec3(math.sin(math.radians(self.camera_yaw)), math.cos(math.radians(self.camera_yaw)), 0)
        right = Vec3(forward.y, -forward.x, 0)
        move = Vec3(0, 0, 0)
        if self.keys["w"]:
            move += forward
        if self.keys["s"]:
            move -= forward
        if self.keys["d"]:
            move += right
        if self.keys["a"]:
            move -= right

        if move.lengthSquared() > 0:
            move.normalize()
            speed = 8.0 if self.keys["shift"] else 5.0
            self.player.setPos(self.player.getPos() + move * speed * dt)
            self.player.setH(math.degrees(math.atan2(move.x, move.y)))
        self.player.setY(max(-28, min(52, self.player.getY())))
        self.player.setX(max(-17, min(17, self.player.getX())))
        self.player_marker.setPos(self.player.getX(), self.player.getY(), 0.035)

        self._update_camera()
        return Task.cont


if __name__ == "__main__":
    OperationNeon().run()
