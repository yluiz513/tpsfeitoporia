# Operation Neon — Reborn

Versão jogável em Python + Panda3D, isolada na branch `operation-neon-reborn`. A branch `main` do projeto original permanece separada.

## Instalação

Dentro da pasta `Reborn`, com o ambiente virtual ativado:

```bash
python -m pip install -r requirements.txt
python main.py
```

## Controles

| Tecla / controle | Ação |
|---|---|
| WASD | Movimentar |
| Mouse | Mirar / girar a câmera |
| Clique esquerdo | Atirar |
| SHIFT | Correr |
| R | Recarregar |
| 1 a 8 | Selecionar arma |
| Q / E | Arma anterior / próxima |
| V | Alternar câmera TPS / FPS |
| Rodinha do mouse | Aproximar / afastar no TPS |
| ESC | Sair |

## Sistemas implementados nesta etapa

- Câmera em terceira pessoa com rotação pelo mouse e zoom.
- Alternância para primeira pessoa.
- Movimento relativo à direção da câmera e corrida.
- Carregadores individuais, cadência, dano por arma e recarga.
- Disparo hitscan, mira central e traçador visual.
- Bots de treino hostis que avançam contra o jogador e causam dano.
- Alvos/bots com vida, eliminação e reaparecimento; jogador também pode ser eliminado e renasce.
- Contador de eliminações e HUD de vida, arma e munição.
- Carregamento do soldado GLB e boneco provisório caso o arquivo não seja encontrado.
- Modelos GLB de armas carregados no suporte visual do jogador; a posição/orientação final ainda pode precisar de ajuste conforme cada arquivo.

## Modelos

Personagens: arquivos em `../Personagens/`.
Armas: arquivos em `../Armas/`.

O jogo procura os modelos na raiz do repositório. Execute o jogo mantendo a estrutura de pastas do ZIP.

## Limites conhecidos desta versão

Esta entrega é um protótipo de combate jogável para validar movimentação, câmera e tiro. Os alvos são manequins estáticos, não soldados com IA. Ainda faltam animações de locomoção/tiro/recarregamento, esqueleto/encaixe preciso da arma na mão, áudio, efeitos de impacto completos, menus integrados e balanceamento final. O mapa definitivo será desenvolvido depois desta etapa de combate.
