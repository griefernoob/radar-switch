# Radar Switch

App (PWA) para Android que mostra os melhores jogos de **Nintendo Switch 2** e **Nintendo Switch** segundo o **Metacritic** (crítica e usuários, com a quantidade de avaliações) e as **promoções da eShop Brasil**, com lista de desejos, modo escuro OLED e notificações.

Funciona no Chrome, Samsung Internet, Edge e outros navegadores. Instalado na tela inicial, abre como um app normal.

## Como funciona

```
GitHub Actions (a cada 2 h)                 GitHub Pages (grátis)            Seu celular
─────────────────────────                   ─────────────────────           ───────────────
lê a eShop Brasil (catálogo + preços)  ──►  site/data/*.json  ──────────►  app instalado
lê o Metacritic (notas por plataforma)      + o app (site/)                 (funciona offline)
compara preços e envia push         ─────────────── push ──────────────►   notificação
```

- **Abas**: **Metascore**, **User Score**, **Promoções**, **Desejos**, **Carrinho** e **Adquiridos**. Busca e Ajustes ficam no topo.
- **Versão Switch 2 × nota global**: um seletor no topo das listas escolhe qual nota ordena e filtra: a da versão de Nintendo Switch 2 (ou de Switch, quando não há versão de Switch 2) ou a nota global do jogo. Cada cartão mostra as duas lado a lado, com o número exato de críticas e de notas de usuários e o **selo de consistência**.
- **Promoções**: ordenáveis por maior desconto %, menor preço R$, maior Metascore, maior User Score e término mais próximo.
- **Detalhes** (toque em qualquer cartão): comparação das notas por versão com o selo, distribuição das avaliações (positivas, mistas e negativas) de críticos e usuários, gráfico da evolução do preço, botões para a Nintendo eShop BR e o Metacritic e o botão **Compartilhar** (abre o menu do Android para mandar preço, desconto e notas pelo WhatsApp).
- **Adquiridos**: marque com ✓ os jogos que você tem. Eles vão para a aba Adquiridos, que soma quanto a coleção custaria hoje (com as promoções em vigor) e sem descontos. Nas outras listas ficam esmaecidos ou ocultos (você escolhe) e saem dos alertas.
- **Pré-venda**: na aba Promoções, o seletor "Pré-venda" lista os jogos em pré-venda na eShop Brasil, por data de lançamento.
- **Carrinho**: separado da lista de desejos, soma quanto custaria comprar agora, quanto você economiza com as promoções e compara com um orçamento opcional.
- **Lista de desejos**: fica salva no celular, com preço-alvo por jogo e a soma para comprar tudo agora. A soma pode incluir tudo, deixar as pré-vendas de fora ou mostrar só as pré-vendas.
- **Backup em JSON**: exporta e importa desejos, carrinho, jogos que você possui, preferências e o histórico de preços desses jogos (Ajustes → Backup).
- **Temas**: automático, claro, escuro e **OLED** (preto absoluto em tudo, ideal para telas AMOLED).
- **Atualização**: o servidor coleta a cada 2 horas; o app busca dados novos quando você abre e em segundo plano.
- **Notificações**: jogo da lista de desejos em promoção, queda de preço, preço-alvo atingido e promoções novas bem avaliadas.

## Publicar (uma vez, uns 10 minutos)

É mais fácil fazer pelo computador.

1. **Crie uma conta** em [github.com](https://github.com) (se ainda não tiver).
2. **Crie um repositório**: botão **New** → nome `radar-switch` → marque **Public** → **Create repository**.
   O repositório precisa ser público para o GitHub Pages ser gratuito. Nenhum dado pessoal fica nele.
3. **Ative o site**: no repositório, **Settings** → **Pages** → em *Build and deployment*, **Source: GitHub Actions**.
4. **Envie os arquivos**: volte à página inicial do repositório, clique em **uploading an existing file** e arraste **todo o conteúdo** desta pasta (incluindo a pasta `.github`). Clique em **Commit changes**.
   - No Mac, a pasta `.github` fica oculta no Finder: aperte `Cmd + Shift + .` para mostrá-la.
   - Confira se o arquivo `.github/workflows/atualizar.yml` apareceu no repositório. Sem ele nada é atualizado.
5. **Acompanhe a primeira coleta**: ela começa sozinha depois do envio (aba **Actions** → **Atualizar dados e publicar**). Se não aparecer nada, toque em **Run workflow**.
   A primeira execução leva uns 10 a 15 minutos. As notas por plataforma de todos os jogos ficam completas ao longo das próximas horas (o servidor busca aos poucos para não sobrecarregar o Metacritic). Uma execução com erro de publicação antes do passo 3 é normal; rode de novo.
6. **Abra no celular**: `https://SEU-USUARIO.github.io/radar-switch/` no Chrome.
7. **Instale**: menu **⋮** → **Adicionar à tela inicial** → **Instalar**.

## Ativar as notificações

No app, em **Ajustes**:

1. **Permitir notificações**.
2. Com o app instalado, a **verificação em segundo plano** liga sozinha (o Android verifica os preços algumas vezes por dia).
3. Para receber o aviso logo que o servidor encontra promoções (recomendado), configure o **push do servidor**:
   1. Toque em **Gerar código de ativação** e depois em **Copiar código**.
   2. No GitHub: **Settings** → **Secrets and variables** → **Actions** → **New repository secret**.
   3. *Name*: `PUSH_CONFIG` · *Secret*: cole o código → **Add secret**.
   4. Teste: **Actions** → **Atualizar dados e publicar** → **Run workflow** → marque **Enviar uma notificação push de teste**.

   O app já traz links diretos para essas páginas. Para mais de um aparelho, gere o código em cada um e cole todos no mesmo segredo, um por linha.

**Dica para Samsung**: em *Configurações → Aplicativos → Chrome → Bateria*, escolha **Sem restrições** para as notificações chegarem sem atraso.

## Como ler as notas

| Termo | Significado |
|---|---|
| **Metascore** | Média das críticas profissionais, 0 a 100. Verde ≥ 75, amarelo 50 a 74, vermelho < 50. |
| **User Score** | Média das notas dos jogadores, 0 a 10. Verde ≥ 7,5. |
| **Versão Switch 2 / Switch** | Nota da versão de Nintendo Switch 2 / Nintendo Switch. |
| **Global** | Nota principal que o Metacritic mostra na página do jogo (vem da plataforma com mais críticas, a "líder"). Nos detalhes aparecem todas as plataformas e a média entre elas. |
| **Selo de consistência** | Margem de erro de 95% da média, calculada pelo número de avaliações e pela divergência entre elas (positivas, mistas e negativas). 🟢 alta: até ±3 no Metascore ou ±0,3 no User Score · 🟡 média: até ±6 ou ±0,6 · 🔴 baixa: acima disso. |
| **Ajustar pela quantidade** | Média bayesiana: (n × nota + k × média) ÷ (n + k), com k = 10 críticas ou 50 notas. Notas com poucas avaliações ficam mais perto da média. |
| **Histórico de preços** | Começa no dia em que esta versão passou a coletar (a eShop não divulga preços antigos) e ganha um ponto a cada mudança de preço. |

## Ajustes avançados

- **Frequência da coleta**: no arquivo `.github/workflows/atualizar.yml`, linha `cron: '23 */2 * * *'` (a cada 2 horas). Para a cada hora: `'23 * * * *'`.
- **Recarregar o Metacritic agora**: **Run workflow** com o modo `completo`.
- Os dados ficam em `site/data/` (o que o app lê; o histórico de preços fica em `site/data/hist/`, dividido em 100 arquivos) e `state/` (histórico completo, menor preço já visto e cache do Metacritic). Não apague `state/`.

## Problemas comuns

| Problema | Solução |
|---|---|
| A execução falha no passo de publicar | Confira o passo 3 (Pages → Source: **GitHub Actions**) e rode de novo. |
| Falha ao salvar dados (`permission denied`) | **Settings → Actions → General → Workflow permissions → Read and write permissions**. |
| O app mostra “Coletando os dados pela primeira vez” | A primeira coleta ainda está rodando; acompanhe na aba **Actions**. |
| Um jogo aparece sem nota | O nome na eShop é muito diferente do Metacritic ou o jogo não tem nota. O cruzamento é automático e melhora a cada coleta. |
| O push parou de chegar | Gere um novo código no app e atualize o segredo `PUSH_CONFIG` (acontece se você reinstalar o app ou limpar os dados do Chrome). |
| A coleta automática parou | O GitHub pausa agendamentos de repositórios sem atividade por 60 dias. As coletas já geram atividade, mas, se acontecer, reative em **Actions**. |
| Metacritic “indisponível” em Ajustes → Dados | O site recusou as consultas temporariamente. O app mantém as notas anteriores e o servidor tenta de novo na próxima execução. |

## Estrutura

```
.github/workflows/atualizar.yml   agenda e publicação
scripts/update.mjs                coleta eShop BR + Metacritic (Node 22, sem dependências)
scripts/notify.mjs                envia o push (Web Push com VAPID)
scripts/lib/                      eShop, Metacritic, cruzamento de títulos, Web Push
site/                             o app (HTML, CSS, JS, service worker, ícones)
site/data/                        dados gerados pela coleta
state/                            histórico de preços e cache do Metacritic
```

App pessoal e não oficial. Usa dados públicos de nintendo.com/pt-br e metacritic.com, com poucas consultas por execução. Preços e notas podem mudar a qualquer momento; confira na eShop antes de comprar.
