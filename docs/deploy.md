# Colocar o LinesFit na VPS

Site e API usam a mesma imagem (`ghcr.io/andrehfull/linesfit`). O Postgres é só do LinesFit e nenhuma porta fica aberta para a internet: quem publica é o Cloudflare Tunnel.

O repositório e a imagem precisam ser públicos: o app consulta a última release sem senha, e a VPS baixa a imagem sem login.

## Primeira instalação

1. Publique a primeira versão (veja "Lançar uma versão") e, no GitHub, confira em **Packages → linesfit** se a imagem está pública.
2. Na Cloudflare, em **Zero Trust → Networks → Tunnels**, crie um túnel, copie o token e adicione um hostname (ex.: `fit.seudominio.com`) apontando para `http://linesfit-web:3000`. Já tem um túnel na VPS? Veja "Usar um túnel que já existe".
3. Na VPS:

```bash
sudo git clone https://github.com/AndrehFull/linesfit.git /opt/linesfit
sudo chown -R "$USER" /opt/linesfit && cd /opt/linesfit
umask 077
cat > .env <<FIM
POSTGRES_PASSWORD=$(openssl rand -hex 24)
PUBLIC_URL=https://fit.seudominio.com
COMPOSE_PROFILES=tunnel
COMPOSE_FILE=compose.prod.yaml
FIM
nano .env        # ajuste PUBLIC_URL e acrescente KIE_API_KEY=... e TUNNEL_TOKEN=...
docker compose up -d --wait
```

4. Abra o endereço e crie sua conta **logo em seguida**: a primeira conta é a dona da instalação e, depois dela, o cadastro fecha. Para trazer os dados do computador, faça a seção abaixo em vez de criar a conta.

## Usar um túnel que já existe

No `.env`, tire `COMPOSE_PROFILES` e `TUNNEL_TOKEN` e use:

```bash
COMPOSE_FILE=compose.prod.yaml:compose.shared-network.yaml
SHARED_NETWORK=nome_da_rede_do_tunel
```

Só o site entra nessa rede. Se ela for overlay do Swarm, precisa aceitar contêineres avulsos: `docker network inspect -f '{{.Attachable}}' NOME` deve responder `true`. No túnel, aponte o hostname para `http://linesfit-web:3000`.

## Trazer os dados do computador

No computador:

```bash
docker compose exec -T postgres pg_dump -U linesfit -Fc --no-owner linesfit > linesfit.dump
scp linesfit.dump debian@SUA_VPS:/opt/linesfit/
```

Na VPS (isto **substitui** o banco de lá):

```bash
docker compose stop api
docker compose exec -T postgres pg_restore -U linesfit -d linesfit --clean --if-exists --no-owner < linesfit.dump
docker compose start api && rm linesfit.dump
```

## Lançar uma versão

```bash
git tag v0.2.0 && git push origin main v0.2.0
```

O GitHub roda os testes, publica a imagem e só então cria a release. O app verifica de hora em hora; para ver na hora, **Perfil → Verificar**. O botão **Atualizar agora** aparece só para a conta dona e faz: cópia do banco, download, troca e recarga da página. Se a versão nova não iniciar, a anterior volta sozinha.

A volta troca o programa, não o banco. Mudanças de banco devem continuar compatíveis com a versão anterior; se não forem, restaure a cópia `update-*`.

O botão troca só site e API. Quando `compose.prod.yaml` ou `deploy/` mudarem, rode na VPS: `git pull && docker compose up -d --wait`.

## Cópias do banco

Uma por dia às 3h30 (guarda 14) e uma antes de cada atualização (guarda 5), no volume `linesfit-prod_backups`. Elas ficam **na mesma VPS**: copie de vez em quando para fora.

```bash
docker compose cp api:/backups ./copias
```

Restaurar uma:

```bash
docker compose stop api
docker compose exec -T postgres pg_restore -U linesfit -d linesfit --clean --if-exists --no-owner < copias/ARQUIVO.dump
docker compose start api
```

## Segurança

- O contêiner `updater` controla o Docker da máquina, o que equivale a root. Ele não abre porta, não recebe parâmetros e só troca `api` e `web`, mas confia na imagem publicada: proteja a conta do GitHub com verificação em duas etapas.
- `docker compose down -v` apaga o banco e as cópias. Para parar, use `docker compose stop`.

## Fotos da evolução e Cloudflare R2 (opcional)

Sem configurar nada, as fotos ficam no volume `photos` da VPS. A cópia diária do banco **não** inclui esse volume: se a VPS se perder, as fotos vão junto.

Com o R2, as fotos e uma segunda cópia diária do banco ficam fora da VPS:

1. No painel da Cloudflare, em R2, crie um bucket (ex.: `linesfit`). Deixe o acesso público desligado.
2. Crie um token de API do R2 com permissão de leitura e escrita **só nesse bucket**.
3. No `.env` da VPS:

```
S3_ENDPOINT=https://<id-da-conta>.r2.cloudflarestorage.com
S3_BUCKET=linesfit
S3_ACCESS_KEY_ID=
S3_SECRET_ACCESS_KEY=
```

4. `docker compose up -d`. As fotos que já estavam na VPS são movidas sozinhas.

Quem instalou a v0.1 precisa trazer o `compose.prod.yaml` novo antes de atualizar (`git pull` e `docker compose up -d`): o botão "Atualizar agora" troca a imagem, mas não esse arquivo. Sem isso, as fotos somem na próxima atualização.
