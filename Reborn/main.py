from direct.showbase.ShowBase import ShowBase
from direct.task import Task
from direct.gui.OnscreenText import OnscreenText
import simplepbr
from panda3d.core import (
    AmbientLight, DirectionalLight, Vec4, Vec3, WindowProperties
)

from weapons import WEAPONS, build_weapon, weapon_summary
from characters import load_character, available_characters, DEFAULT_CHARACTER


class OperationNeon(ShowBase):
    def __init__(self):
        super().__init__()
        simplepbr.init()
        self.disableMouse()
        props = WindowProperties()
        props.setSize(1280, 720)
        props.setTitle("Operation Neon — Reborn")
        self.win.requestProperties(props)
        self.setBackgroundColor(0.025, 0.035, 0.052, 1)

        ambient = AmbientLight("ambient")
        ambient.setColor(Vec4(.62, .66, .72, 1))
        self.render.setLight(self.render.attachNewNode(ambient))

        sun = DirectionalLight("sun")
        sun.setColor(Vec4(1.0, .94, .86, 1))
        sun_np = self.render.attachNewNode(sun)
        sun_np.setHpr(-35, -55, 0)
        self.render.setLight(sun_np)

        # Clean, wide display floor for the imported weapon models.
        ground = self.loader.loadModel("models/box")
        ground.reparentTo(self.render)
        ground.setScale(14, 9, .12)
        ground.setPos(0, 0, -1.15)
        ground.setColor(.075, .095, .12, 1)
        ground.setTextureOff(1)

        self.weapon_names = list(WEAPONS.keys())
        self.weapon_nodes = {}
        self.active_weapon = self.weapon_names[0]

        # Display the real GLB assets in two rows, with room between them.
        for index, name in enumerate(self.weapon_names):
            row = index // 4
            column = index % 4
            x = (column - 1.5) * 5.5
            y = 2.3 if row == 0 else -3.0
            node = build_weapon(self.loader, self.render, name)
            node.setPos(x, y, -.35)
            node.setH(0)
            self.weapon_nodes[name] = node

        self.keys = {key: False for key in ("w", "a", "s", "d")}
        for key in self.keys:
            self.accept(key, self.set_key, [key, True])
            self.accept(key + "-up", self.set_key, [key, False])

        for index, name in enumerate(self.weapon_names, start=1):
            self.accept(str(index), self.select_weapon, [name])
        self.accept("v", self.toggle_camera)
        self.accept("escape", self.userExit)

        self.fps = False
        self.player = self.render.attachNewNode("player-placeholder")
        self.player.setPos(0, -7, 0)
        self.character_model = load_character(self.loader, self.player, DEFAULT_CHARACTER)
        self.camera.setPos(0, -17, 8)
        self.camera.lookAt(self.player)

        self.hud = OnscreenText(
            text="OPERATION NEON  |  WASD mover  |  V FPS/TPS  |  1-8 selecionar arma  |  ESC sair",
            pos=(-1.28, .92), scale=.035, fg=(.78, .9, 1, 1), align=0
        )
        self.weapon_hud = OnscreenText(
            text="MOSTRUÁRIO 3D  |  " + weapon_summary(self.active_weapon),
            pos=(-1.28, .84), scale=.033, fg=(1, .78, .35, 1), align=0
        )
        self.status_hud = OnscreenText(
            text=(f"Personagem: {DEFAULT_CHARACTER} | {len(available_characters())} modelos encontrados em Personagens/" if self.character_model else "Nenhum personagem GLB encontrado em Personagens/"),
            pos=(-1.28, -.93), scale=.032, fg=(.55, .85, .72, 1), align=0
        )

        self.taskMgr.add(self.update, "player-update")

    def select_weapon(self, name):
        self.active_weapon = name
        self.weapon_hud.setText("SELECIONADA  |  " + weapon_summary(name))
        for weapon_name, node in self.weapon_nodes.items():
            if weapon_name == name:
                node.setColorScale(1.18, 1.12, .82, 1)
            else:
                node.setColorScale(1, 1, 1, 1)

    def set_key(self, key, down):
        self.keys[key] = down

    def toggle_camera(self):
        self.fps = not self.fps
        if self.fps:
            self.camera.setPos(
                self.player.getX(), self.player.getY() - .15, 1.25
            )
            self.camera.setHpr(self.player.getH(), 0, 0)
        else:
            self.camera.setPos(
                self.player.getX(), self.player.getY() - 17, 8
            )
            self.camera.lookAt(self.player)

    def update(self, task):
        dt = min(globalClock.getDt(), .05)
        move = Vec3(0, 0, 0)
        if self.keys["w"]:
            move.y += 1
        if self.keys["s"]:
            move.y -= 1
        if self.keys["a"]:
            move.x -= 1
        if self.keys["d"]:
            move.x += 1

        if move.lengthSquared():
            move.normalize()
            self.player.setPos(self.player.getPos() + move * (5 * dt))

        if not self.fps:
            self.camera.setPos(
                self.player.getX(), self.player.getY() - 17, 8
            )
            self.camera.lookAt(self.player)
        return Task.cont


if __name__ == "__main__":
    OperationNeon().run()
