from direct.showbase.ShowBase import ShowBase
from direct.task import Task
from direct.gui.OnscreenText import OnscreenText
from panda3d.core import (
    AmbientLight, DirectionalLight, Vec3, Vec4, WindowProperties,
    Fog, TextNode, LineSegs
)
import math
import simplepbr

from characters import load_character, DEFAULT_CHARACTER
from weapons import WEAPONS, build_weapon


WEAPON_STATS = {
    "Breaker": {"damage": 95, "rate": 1.0, "mag": 5, "reload": 2.8, "range": 90},
    "Kai-9": {"damage": 17, "rate": 11.0, "mag": 32, "reload": 1.7, "range": 42},
    "MX15": {"damage": 22, "rate": 8.5, "mag": 28, "reload": 1.8, "range": 55},
    "Revolver": {"damage": 48, "rate": 2.2, "mag": 6, "reload": 2.0, "range": 55},
    "V12": {"damage": 18, "rate": 1.1, "mag": 8, "reload": 2.5, "range": 24},
    "Viper-9": {"damage": 19, "rate": 9.5, "mag": 36, "reload": 1.9, "range": 48},
    "XR-16": {"damage": 26, "rate": 7.2, "mag": 30, "reload": 2.0, "range": 75},
    "Arma misteriosa": {"damage": 30, "rate": 5.0, "mag": 24, "reload": 2.0, "range": 50},
}


class OperationNeon(ShowBase):
    """Playable TPS combat prototype. The full authored map comes next."""

    def __init__(self):
        super().__init__()
        self.disableMouse()
        props = WindowProperties()
        props.setSize(1280, 720)
        props.setTitle("OPERATION NEON | REBORN")
        props.setCursorHidden(True)
        self.win.requestProperties(props)
        simplepbr.init()
        self.setBackgroundColor(0.025, 0.04, 0.065, 1)

        self._setup_lighting()
        self._build_training_range()
        self._setup_player()
        self._setup_targets()
        self._setup_weapon()
        self._setup_controls()
        self._setup_hud()

        self.camera_yaw = 0.0
        self.camera_pitch = 10.0
        self.camera_distance = 6.2
        self.first_person = False
        self.mouse_sensitivity = 0.15
        self.mouse_locked = True
        self.fire_cooldown = 0.0
        self.reloading = False
        self.reload_task = None
        self.kills = 0
        self.health = 100
        self.player_alive = True
        self.message_task = None
        self._center_mouse()
        self._update_camera()
        self._refresh_hud()
        self.taskMgr.add(self.update, "operation-neon-update")

    # ------------------------------------------------------------------
    # Scene
    # ------------------------------------------------------------------
    def _setup_lighting(self):
        ambient = AmbientLight("ambient")
        ambient.setColor(Vec4(0.56, 0.63, 0.73, 1))
        self.render.setLight(self.render.attachNewNode(ambient))
        sun = DirectionalLight("sun")
        sun.setColor(Vec4(1.0, 0.91, 0.78, 1))
        sun_np = self.render.attachNewNode(sun)
        sun_np.setHpr(-32, -48, 0)
        self.render.setLight(sun_np)
        fog = Fog("range-fog")
        fog.setColor(0.025, 0.04, 0.065)
        fog.setExpDensity(0.0045)
        self.render.setFog(fog)

    def _box(self, name, pos, scale, color, parent=None):
        node = self.loader.loadModel("models/box")
        node.setName(name)
        node.reparentTo(parent or self.render)
        node.setPos(*pos)
        node.setScale(*scale)
        node.setColor(*color)
        node.setTextureOff(1)
        node.setTwoSided(True)
        return node

    def _build_training_range(self):
        # Temporary combat test space. The designed battlefield is a separate next stage.
        self._box("ground", (0, 8, -0.4), (65, 75, 0.4), (0.10, 0.13, 0.15, 1))
        self._box("center-lane", (0, 10, 0.012), (4.8, 55, 0.02), (0.16, 0.18, 0.18, 1))
        for y in range(-25, 61, 8):
            self._box("lane-stripe", (0, y, 0.04), (0.045, 1.4, 0.012), (0.78, 0.66, 0.36, 1))
        covers = [
            (-7, 4, 2.0, 2.0, 1.2), (7, 8, 2.0, 2.0, 1.35),
            (-5, 18, 2.5, 1.1, 0.9), (6, 24, 2.1, 1.4, 1.3),
            (-11, 31, 1.3, 2.7, 1.6), (11, 37, 1.3, 2.7, 1.6),
            (-4, 46, 2.0, 1.2, 1.0), (5, 53, 2.0, 1.2, 1.0),
        ]
        for x, y, sx, sy, sz in covers:
            self._box("concrete-cover", (x, y, sz), (sx, sy, sz), (0.23, 0.26, 0.28, 1))
        for x in (-20, 20):
            self._box("industrial-building", (x, 22, 3.6), (5.5, 17, 3.6), (0.12, 0.16, 0.20, 1))
            self._box("building-roof", (x, 22, 7.3), (5.8, 17.3, 0.18), (0.22, 0.27, 0.30, 1))
        for x in (-15, 15):
            for y in (-10, 10, 30, 50):
                self._box("lamp-post", (x, y, 3), (0.12, 0.12, 3), (0.16, 0.19, 0.21, 1))
                lamp = self.loader.loadModel("models/misc/sphere")
                lamp.reparentTo(self.render)
                lamp.setPos(x, y, 6.1)
                lamp.setScale(0.22)
                lamp.setColor(0.45, 0.75, 0.88, 1)

    # ------------------------------------------------------------------
    # Player and weapon
    # ------------------------------------------------------------------
    def _setup_player(self):
        self.player = self.render.attachNewNode("player-root")
        self.player.setPos(0, -9, 0)
        self.character_model = load_character(self.loader, self.player, DEFAULT_CHARACTER)
        if self.character_model is None:
            self.character_model = self._fallback_soldier(self.player)
            self.character_status = "Soldado provisório (GLB não carregou; veja o terminal)"
        else:
            self.character_status = DEFAULT_CHARACTER + " carregado"

        self.player_marker = self.loader.loadModel("models/misc/sphere")
        self.player_marker.reparentTo(self.render)
        self.player_marker.setScale(0.58, 0.58, 0.018)
        self.player_marker.setPos(0, -9, 0.025)
        self.player_marker.setColor(0.08, 0.48, 0.68, 0.65)
        self.player_marker.setTransparency(True)

    def _fallback_soldier(self, parent):
        root = parent.attachNewNode("fallback-soldier")
        parts = [
            ("body", (0, 0, 1.05), (0.34, 0.23, 0.48), (0.16, 0.22, 0.19, 1), "box"),
            ("vest", (0, -0.02, 1.14), (0.37, 0.25, 0.31), (0.27, 0.31, 0.25, 1), "box"),
            ("head", (0, 0, 1.72), (0.19, 0.19, 0.23), (0.55, 0.40, 0.30, 1), "sphere"),
            ("helmet", (0, 0, 1.91), (0.22, 0.22, 0.12), (0.12, 0.18, 0.16, 1), "sphere"),
            ("left-leg", (-0.16, 0, 0.43), (0.13, 0.16, 0.43), (0.10, 0.13, 0.14, 1), "box"),
            ("right-leg", (0.16, 0, 0.43), (0.13, 0.16, 0.43), (0.10, 0.13, 0.14, 1), "box"),
            ("left-arm", (-0.43, 0, 1.13), (0.13, 0.15, 0.38), (0.18, 0.24, 0.21, 1), "box"),
            ("right-arm", (0.43, 0, 1.13), (0.13, 0.15, 0.38), (0.18, 0.24, 0.21, 1), "box"),
        ]
        for name, pos, scale, color, shape in parts:
            model = self.loader.loadModel("models/misc/sphere" if shape == "sphere" else "models/box")
            model.setName(name)
            model.reparentTo(root)
            model.setPos(*pos)
            model.setScale(*scale)
            model.setColor(*color)
            model.setTextureOff(1)
        return root

    def _setup_weapon(self):
        self.weapon_names = list(WEAPONS.keys())
        self.weapon_index = 0
        self.weapon_name = self.weapon_names[self.weapon_index]
        self.weapon_node = None
        self.weapon_mount = self.player.attachNewNode("weapon-mount")
        self.weapon_mount.setPos(0.38, 0.34, 1.23)
        self.weapon_mount.setHpr(0, 0, 0)
        self.ammo = {}
        for name in self.weapon_names:
            self.ammo[name] = WEAPON_STATS[name]["mag"]
        self._load_selected_weapon()

    def _load_selected_weapon(self):
        if self.weapon_node:
            self.weapon_node.removeNode()
            self.weapon_node = None
        try:
            self.weapon_node = build_weapon(self.loader, self.weapon_mount, self.weapon_name)
            self.weapon_node.setScale(0.43)
            self.weapon_node.setHpr(0, 0, 0)
        except Exception as exc:
            print(f"[WEAPON] Não foi possível carregar {self.weapon_name}: {exc!r}")
            self.weapon_node = self._box(
                "temporary-weapon", (0, 0, 0), (0.10, 0.55, 0.10),
                (0.12, 0.14, 0.15, 1), self.weapon_mount
            )
        if hasattr(self, "weapon_hud"):
            self._refresh_hud()

    # ------------------------------------------------------------------
    # Targets and shooting
    # ------------------------------------------------------------------
    def _setup_targets(self):
        self.targets = []
        positions = [(-5, 17), (0, 25), (5, 34), (-7, 43), (7, 51)]
        for index, (x, y) in enumerate(positions):
            self._spawn_target(index, x, y)

    def _spawn_target(self, target_id, x, y):
        root = self.render.attachNewNode(f"target-{target_id}")
        root.setPos(x, y, 0)
        body = self._box("target-body", (0, 0, 0.95), (0.42, 0.34, 0.75), (0.40, 0.16, 0.12, 1), root)
        head = self.loader.loadModel("models/misc/sphere")
        head.reparentTo(root)
        head.setPos(0, 0, 1.85)
        head.setScale(0.27, 0.27, 0.27)
        head.setColor(0.72, 0.58, 0.36, 1)
        target = {"id": target_id, "root": root, "hp": 100, "x": x, "y": y, "body": body, "cooldown": 0.7 + target_id * 0.25}
        self.targets.append(target)
        return target

    def _aim_direction(self):
        return self.camera.getQuat(self.render).getForward()

    def fire(self):
        if not self.player_alive or self.reloading or self.fire_cooldown > 0:
            return
        stats = WEAPON_STATS[self.weapon_name]
        if self.ammo[self.weapon_name] <= 0:
            self._set_message("SEM MUNIÇÃO — pressione R para recarregar")
            return
        self.ammo[self.weapon_name] -= 1
        self.fire_cooldown = 1.0 / stats["rate"]
        origin = self.camera.getPos(self.render)
        direction = self._aim_direction()
        end = origin + direction * stats["range"]
        hit_target = None
        best_distance = stats["range"] + 1
        for target in self.targets:
            if target["hp"] <= 0:
                continue
            center = target["root"].getPos(self.render) + Vec3(0, 0, 1.2)
            relative = center - origin
            along = relative.dot(direction)
            if along <= 0 or along > stats["range"]:
                continue
            closest = origin + direction * along
            perpendicular = (center - closest).length()
            if perpendicular < 0.72 and along < best_distance:
                best_distance = along
                hit_target = target
        if hit_target:
            end = hit_target["root"].getPos(self.render) + Vec3(0, 0, 1.2)
            self._damage_target(hit_target, stats["damage"])
            self._set_message(f"ACERTO! -{stats['damage']} HP")
        else:
            self._set_message("TIRO")
        self._draw_tracer(origin, end)
        self._refresh_hud()

    def _draw_tracer(self, start, end):
        lines = LineSegs("shot-tracer")
        lines.setThickness(2.0)
        lines.setColor(1.0, 0.78, 0.32, 0.9)
        lines.moveTo(start.x, start.y, start.z)
        lines.drawTo(end.x, end.y, end.z)
        node = self.render.attachNewNode(lines.create())
        self.taskMgr.doMethodLater(0.075, self._remove_effect, "remove-tracer", extraArgs=[node], appendTask=True)

    def _remove_effect(self, node, task):
        if not node.isEmpty():
            node.removeNode()
        return Task.done

    def _damage_target(self, target, damage):
        target["hp"] -= damage
        if target["hp"] <= 0:
            target["root"].hide()
            self.kills += 1
            self._set_message("ALVO ELIMINADO")
            self.taskMgr.doMethodLater(
                3.0, self._respawn_target, f"respawn-{target['id']}",
                extraArgs=[target], appendTask=True
            )
        else:
            target["body"].setColor(0.75, 0.10, 0.08, 1)
        self._refresh_hud()

    def _respawn_target(self, target, task):
        target["hp"] = 100
        target["root"].setPos(target["x"], target["y"], 0)
        target["root"].show()
        target["body"].setColor(0.40, 0.16, 0.12, 1)
        target["cooldown"] = 1.0
        return Task.done

    def _update_targets(self, dt):
        if not self.player_alive:
            return
        player_pos = self.player.getPos(self.render)
        for target in self.targets:
            if target["hp"] <= 0:
                continue
            target["cooldown"] = max(0.0, target["cooldown"] - dt)
            enemy_pos = target["root"].getPos(self.render)
            delta = Vec3(player_pos.x - enemy_pos.x, player_pos.y - enemy_pos.y, 0)
            distance = delta.length()
            if distance > 7.0:
                delta.normalize()
                speed = 1.15 if distance > 12 else 0.65
                target["root"].setPos(enemy_pos + delta * speed * dt)
                target["root"].setX(max(-15, min(15, target["root"].getX())))
                target["root"].setY(max(-20, min(56, target["root"].getY())))
            if distance < 23.0 and target["cooldown"] <= 0:
                target["cooldown"] = 1.55
                start = enemy_pos + Vec3(0, 0, 1.35)
                end = player_pos + Vec3(0, 0, 1.25)
                self._draw_tracer(start, end)
                self._damage_player(7)

    def _damage_player(self, amount):
        if not self.player_alive:
            return
        self.health = max(0, self.health - amount)
        if self.health <= 0:
            self.player_alive = False
            self.player.hide()
            self.player_marker.hide()
            self._set_message("VOCÊ FOI ELIMINADO — retornando...")
            self.taskMgr.doMethodLater(2.5, self._respawn_player, "player-respawn")
        self._refresh_hud()

    def _respawn_player(self, task):
        self.player.setPos(0, -9, 0)
        self.player.show()
        self.player_marker.show()
        self.health = 100
        self.player_alive = True
        self._set_message("VOCÊ VOLTOU AO COMBATE")
        self._refresh_hud()
        return Task.done

    # ------------------------------------------------------------------
    # Input, reload and camera
    # ------------------------------------------------------------------
    def _setup_controls(self):
        self.keys = {key: False for key in ("w", "a", "s", "d", "shift")}
        for key in ("w", "a", "s", "d", "shift"):
            self.accept(key, self._set_key, [key, True])
            self.accept(key + "-up", self._set_key, [key, False])
        self.accept("mouse1", self.fire)
        self.accept("r", self.reload)
        self.accept("v", self.toggle_camera)
        self.accept("escape", self.userExit)
        self.accept("wheel_up", self.zoom_camera, [-0.5])
        self.accept("wheel_down", self.zoom_camera, [0.5])
        self.accept("q", self.next_weapon, [-1])
        self.accept("e", self.next_weapon, [1])
        for index, name in enumerate(self.weapon_names, start=1):
            self.accept(str(index), self.select_weapon, [name])

    def _set_key(self, key, value):
        self.keys[key] = value

    def _center_mouse(self):
        if self.win:
            self.win.movePointer(0, self.win.getXSize() // 2, self.win.getYSize() // 2)

    def _update_mouse(self):
        if not self.mouse_locked or not self.win or not self.win.hasPointer(0):
            return
        pointer = self.win.getPointer(0)
        cx, cy = self.win.getXSize() // 2, self.win.getYSize() // 2
        dx, dy = pointer.getX() - cx, pointer.getY() - cy
        if dx or dy:
            self.camera_yaw = (self.camera_yaw - dx * self.mouse_sensitivity) % 360
            self.camera_pitch = max(-25, min(55, self.camera_pitch + dy * self.mouse_sensitivity))
            self.win.movePointer(0, cx, cy)

    def _update_camera(self):
        focus = self.player.getPos() + Vec3(0, 0, 1.42)
        if self.first_person:
            self.camera.setPos(focus + Vec3(0, 0, 0.10))
            self.camera.setHpr(self.camera_yaw, -self.camera_pitch, 0)
            return
        yaw = math.radians(self.camera_yaw)
        pitch = math.radians(self.camera_pitch)
        horizontal = self.camera_distance * math.cos(pitch)
        offset = Vec3(
            math.sin(yaw) * horizontal,
            -math.cos(yaw) * horizontal,
            self.camera_distance * math.sin(pitch) + 0.45
        )
        self.camera.setPos(focus + offset)
        self.camera.lookAt(focus)

    def toggle_camera(self):
        self.first_person = not self.first_person
        if self.first_person:
            self.camera_distance = 0.05
            self.mode_label.setText("FPS")
        else:
            self.camera_distance = 6.2
            self.mode_label.setText("TPS")

    def zoom_camera(self, amount):
        if not self.first_person:
            self.camera_distance = max(3.0, min(10.5, self.camera_distance + amount))

    def next_weapon(self, step):
        index = (self.weapon_index + step) % len(self.weapon_names)
        self.select_weapon(self.weapon_names[index])

    def select_weapon(self, name):
        if self.reloading or name not in self.weapon_names:
            return
        self.weapon_index = self.weapon_names.index(name)
        self.weapon_name = name
        self._load_selected_weapon()

    def reload(self):
        if self.reloading:
            return
        stats = WEAPON_STATS[self.weapon_name]
        if self.ammo[self.weapon_name] >= stats["mag"]:
            self._set_message("CARREGADOR CHEIO")
            return
        self.reloading = True
        self._set_message("RECARREGANDO...")
        self.reload_task = self.taskMgr.doMethodLater(
            stats["reload"], self._finish_reload, "finish-reload"
        )
        self._refresh_hud()

    def _finish_reload(self, task):
        self.ammo[self.weapon_name] = WEAPON_STATS[self.weapon_name]["mag"]
        self.reloading = False
        self._set_message("RECARREGADO")
        self._refresh_hud()
        return Task.done

    # ------------------------------------------------------------------
    # HUD and update
    # ------------------------------------------------------------------
    def _setup_hud(self):
        self.top_hud = OnscreenText(
            text="OPERATION NEON  |  WASD mover  |  MOUSE mirar  |  SHIFT correr  |  V FPS/TPS",
            pos=(-1.30, 0.95), scale=0.032, fg=(0.80, 0.91, 1, 1),
            align=TextNode.ALeft, mayChange=True
        )
        self.weapon_hud = OnscreenText(
            text="", pos=(-1.29, -0.84), scale=0.043,
            fg=(1, 0.82, 0.42, 1), align=TextNode.ALeft, mayChange=True
        )
        self.stats_hud = OnscreenText(
            text="", pos=(-1.29, -0.92), scale=0.032,
            fg=(0.72, 0.84, 0.91, 1), align=TextNode.ALeft, mayChange=True
        )
        self.mode_label = OnscreenText(
            text="TPS", pos=(1.28, 0.95), scale=0.04,
            fg=(0.32, 0.82, 1, 1), align=TextNode.ARight, mayChange=True
        )
        self.crosshair = OnscreenText(
            text="+", pos=(0, -0.015), scale=0.06,
            fg=(0.94, 0.96, 1, 0.95), align=TextNode.ACenter
        )
        self.message_hud = OnscreenText(
            text="", pos=(0, -0.78), scale=0.045,
            fg=(1, 0.83, 0.42, 1), align=TextNode.ACenter, mayChange=True
        )

    def _set_message(self, text):
        self.message_hud.setText(text)
        if self.message_task:
            self.taskMgr.remove(self.message_task)
        self.message_task = self.taskMgr.doMethodLater(
            1.25, self._clear_message, "clear-message"
        )

    def _clear_message(self, task):
        self.message_hud.setText("")
        self.message_task = None
        return Task.done

    def _refresh_hud(self):
        stats = WEAPON_STATS[self.weapon_name]
        ammo = self.ammo[self.weapon_name]
        reload_text = "  |  RECARREGANDO" if self.reloading else ""
        self.weapon_hud.setText(f"{self.weapon_name.upper()}   {ammo}/{stats['mag']}{reload_text}")
        self.stats_hud.setText(
            f"VIDA {self.health}   |   ELIMINAÇÕES {self.kills}   |   DANO {stats['damage']}   |   1-8/Q-E trocar  |  R recarregar  |  Clique atirar"
        )

    def update(self, task):
        dt = min(globalClock.getDt(), 0.05)
        self._update_mouse()
        self.fire_cooldown = max(0.0, self.fire_cooldown - dt)

        forward = Vec3(
            -math.sin(math.radians(self.camera_yaw)),
            math.cos(math.radians(self.camera_yaw)), 0
        )
        right = Vec3(forward.y, -forward.x, 0)
        movement = Vec3(0, 0, 0)
        if self.keys["w"]:
            movement += forward
        if self.keys["s"]:
            movement -= forward
        if self.keys["d"]:
            movement += right
        if self.keys["a"]:
            movement -= right
        if movement.lengthSquared() > 0:
            movement.normalize()
            speed = 8.0 if self.keys["shift"] else 5.0
            self.player.setPos(self.player.getPos() + movement * speed * dt)

        if self.player_alive:
            self.player.setX(max(-16, min(16, self.player.getX())))
            self.player.setY(max(-24, min(58, self.player.getY())))
            # Face the direction the camera is aiming; movement remains camera-relative.
            self.player.setH(self.camera_yaw)
            self.player_marker.setPos(self.player.getX(), self.player.getY(), 0.025)
            self._update_targets(dt)
        self._update_camera()
        return Task.cont


if __name__ == "__main__":
    OperationNeon().run()
