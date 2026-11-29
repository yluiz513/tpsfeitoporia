from direct.showbase.ShowBase import ShowBase
from direct.task import Task
from panda3d.core import AmbientLight, DirectionalLight, Vec4, Vec3, WindowProperties
from direct.gui.OnscreenText import OnscreenText
from weapons import WEAPONS, build_weapon, weapon_summary


class OperationNeon(ShowBase):
    def __init__(self):
        super().__init__()
        self.setWindowTitle("Operation Neon — Reborn")
        self.setBackgroundColor(0.025, 0.035, 0.052, 1)
        self.disableMouse()
        props = WindowProperties()
        props.setSize(1280, 720)
        self.win.requestProperties(props)

        ambient = AmbientLight("ambient")
        ambient.setColor(Vec4(.48, .52, .60, 1))
        self.render.setLight(self.render.attachNewNode(ambient))
        sun = DirectionalLight("sun")
        sun.setColor(Vec4(1, .93, .82, 1))
        sun_np = self.render.attachNewNode(sun)
        sun_np.setHpr(-35, -55, 0)
        self.render.setLight(sun_np)

        ground = self.loader.loadModel("models/box")
        ground.reparentTo(self.render)
        ground.setScale(35, 35, .12)
        ground.setPos(0, 0, -1.2)
        ground.setColor(.12, .16, .19, 1)

        self.player = self.loader.loadModel("models/box")
        self.player.reparentTo(self.render)
        self.player.setScale(.45, .35, 1)
        self.player.setColor(.18, .58, .76, 1)
        self.player.setPos(0, 0, 0)

        # First weapon pass: four procedural 3D meshes, no particles/VFX.
        self.weapon_names = ("Viper-9", "XR-16", "Breaker", "Mamute")
        self.weapon_nodes = {}
        self.active_weapon = "Viper-9"
        for index, name in enumerate(self.weapon_names):
            node = build_weapon(self.loader, self.render, name)
            node.setPos(-3.6 + index * 2.4, 0.15, 0.85)
            node.setH(90)
            self.weapon_nodes[name] = node
        self.weapon_nodes[self.active_weapon].setColorScale(1, 1, 1, 1)

        self.keys = {k: False for k in ("w", "a", "s", "d")}
        for k in self.keys:
            self.accept(k, self.set_key, [k, True])
            self.accept(k + "-up", self.set_key, [k, False])
        self.accept("v", self.toggle_camera)
        self.accept("1", self.select_weapon, ["Viper-9"])
        self.accept("2", self.select_weapon, ["XR-16"])
        self.accept("3", self.select_weapon, ["Breaker"])
        self.accept("4", self.select_weapon, ["Mamute"])
        self.accept("escape", self.userExit)
        self.fps = False
        self.camera.setPos(0, -12, 5)
        self.camera.lookAt(self.player)

        self.hud = OnscreenText(
            text="OPERATION NEON  |  WASD mover  |  V FPS/TPS  |  1-4 armas  |  ESC sair",
            pos=(-1.28, .92), scale=.04, fg=(.75, .9, 1, 1), align=0
        )
        self.weapon_hud = OnscreenText(
            text=weapon_summary(self.active_weapon),
            pos=(-1.28, .84), scale=.038, fg=(1, .78, .35, 1), align=0
        )
        self.taskMgr.add(self.update, "player-update")

    def select_weapon(self, name):
        self.active_weapon = name
        self.weapon_hud.setText(weapon_summary(name))

    def set_key(self, key, down):
        self.keys[key] = down

    def toggle_camera(self):
        self.fps = not self.fps
        if self.fps:
            self.camera.setPos(self.player.getX(), self.player.getY() - .15, 1.25)
            self.camera.setHpr(self.player.getH(), 0, 0)
        else:
            self.camera.setPos(self.player.getX(), self.player.getY() - 12, 5)
            self.camera.lookAt(self.player)

    def update(self, task):
        dt = min(globalClock.getDt(), .05)
        move = Vec3(0, 0, 0)
        if self.keys["w"]: move.y += 1
        if self.keys["s"]: move.y -= 1
        if self.keys["a"]: move.x -= 1
        if self.keys["d"]: move.x += 1
        if move.lengthSquared():
            move.normalize()
            self.player.setPos(self.player.getPos() + move * (5 * dt))
        if not self.fps:
            self.camera.setPos(self.player.getX(), self.player.getY() - 12, 5)
            self.camera.lookAt(self.player)
        return Task.cont


if __name__ == "__main__":
    OperationNeon().run()
