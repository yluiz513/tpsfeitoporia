# Operation Neon

## Rodar localmente

Requer Node.js 20 ou mais recente.

```sh
npm install
npm start
```

Abra `http://127.0.0.1:4174`. O servidor local começa aceitando conexões somente do próprio computador.

## Versão mobile

No celular, abra `http://127.0.0.1:4174/mobile.html` (ou `/mobile.html` no endereço hospedado). Ela oferece joystick virtual, mira por toque e botões para atirar, pular, agachar, usar habilidade, recarregar, coletar itens e trocar de arma. Para jogar pela rede Wi-Fi, use o endereço da máquina indicado acima.

Para testar com outras pessoas na mesma rede Wi-Fi:

```sh
HOST=0.0.0.0 npm start
```

Compartilhe o endereço local da máquina e o código da sala. Não exponha essa configuração HTTP à internet.

## Multiplayer pela internet

As salas privadas aceitam até 35 contas. O líder cria uma sala, compartilha o código e inicia a partida PvP; os pontos de entrada são espalhados em uma formação para reduzir aglomerações. Uma vitória concede 30 pontos de patente; os demais participantes recebem 10. Esses pontos são atualizados e armazenados pelo servidor, não por partidas offline.

Para acesso público, hospede o servidor atrás de um proxy HTTPS confiável e configure:

```sh
PUBLIC_ORIGIN=https://seu-dominio.example SECURE_COOKIES=1 npm start
```

O proxy deve encaminhar HTTP e WebSocket (`/ws`) ao processo Node. Configure DNS, TLS e firewall no provedor de hospedagem; este projeto não implanta nem publica um servidor automaticamente. Mantenha uma única instância do processo, pois as contas são salvas em `data/accounts.json`.

## Contas e dados

- Nomes de usuário: 3–18 letras, números ou `_`.
- Senhas: 12–128 bytes. São armazenadas como hashes `scrypt`; o servidor nunca salva a senha em texto puro.
- Sessões usam cookies `HttpOnly` e `SameSite=Strict`, expiram em 12 horas e são encerradas quando a conta sai.
- O servidor aplica limite de tentativas, valida a origem das requisições e exige autenticação para salas.
- Pontos de patente ficam na conta do servidor. Moedas, roupas e skins compradas ficam salvas localmente no navegador e ainda não são sincronizadas entre dispositivos.
- Não use HTTP público para fazer login. Não compartilhe sua senha no chat.
- Em **Online → Backup do perfil**, baixe um `.txt` para levar nick, moedas, XP, patente, roupas, passes, operador e skins para outro navegador. Para restaurar, escolha o arquivo e clique em **Ler e salvar perfil**; a importação substitui o perfil local após confirmação. Senha e sessão da conta online nunca entram no arquivo; a patente competitiva continua sendo validada pelo servidor.
- Guarde o backup `.txt` em local seguro. Ele contém apenas dados de progresso e cosméticos do perfil.

## Mapas, passes e visuais

O jogo tem cinco mapas ampliados com cenários próprios: ruas em ruínas, dunas e fortificações, ruínas tomadas pela floresta, pátio de contêineres portuários e uma base de pesquisa polar. Os cenários usam texturas procedurais locais, sem baixar modelos ou imagens externos. O passe Relíquia Astral tem 12 níveis; a calça do conjunto fica como recompensa final, no nível 12. Bastião Boreal e Fronteira Rubra são trilhas adicionais, com roupas e skins de arma exclusivas.

## Testes e artes

```sh
npm test
python3 generate_weapon_art.py
python3 generate_rank_icons.py
```
