# Escala Decathlon

Aplicação web da equipe, publicada no GitHub Pages:
**https://whatyson2.github.io/escala-decathlon/**

É um conjunto de páginas HTML independentes (sem build), que leem planilhas do
Google Sheets e usam o Firebase (Firestore) para login, perfis, avisos e
progresso de filmes. A página principal é o `vitPerfil.html`.

---

## Página principal — `vitPerfil.html`

É a aplicação em si. O que ela faz:

### Login e sessão
- Login geral (usuário + senha) e login dentro do perfil do colaborador.
- Login com biometria (impressão digital / Face ID) quando o aparelho suporta.
- Cada login real é registrado na coleção `logs_acesso` do Firestore, com
  colaborador, dia/hora (horário de São Paulo), aparelho/navegador, método
  (senha, senha pelo perfil ou biometria), tamanho de tela e idioma.
  Sessões restauradas não geram log.
- Ao clicar em **Sair** (geral ou no perfil), a sessão termina e a tela de
  login abre na hora.
- Ao fazer login, abre a tela principal da **Equipe**, sem nenhum perfil
  selecionado (exceto o Convidado, que abre o próprio perfil).
- Colaborador novo que aparece na planilha é criado automaticamente no
  Firebase, com o primeiro nome como usuário e a senha padrão definida pelo
  administrador. No primeiro acesso com a senha padrão, o sistema obriga a
  trocar a senha (nova senha + confirmação).

### Escala da equipe
- Lê a aba **Backup Atualizado** da planilha **Projeto Escala** (nomes na
  coluna B, mês na linha 2, dia na linha 5).
- Códigos da planilha: `A` abertura, `I` intermediário, `F` fechamento,
  `PA` permanente de abertura, `PF` permanente de fechamento, `FG`/`FF`
  folga, `VG` viagem.
- Mostra a equipe do dia agrupada por setor, filtros por setor (e **Todos**),
  perfis personalizados na tela inicial e aniversariantes do mês.
- Clicar na logo volta para a tela inicial, sem colaborador selecionado.
- O cabeçalho azul (`mainHeader`) retrai ao rolar **somente em telas de
  celular** (abaixo de 768px); retraído, mostra o nome do usuário logado e
  deixa só o menu de links e o ícone de atualizar, com Equipe, Avisos, Clube
  e Plus e Carga Horária no topo do menu, destacando a página atual. Em
  tablet/desktop o cabeçalho fica sempre expandido.
- Abrir o menu de links trava a rolagem da tela de fundo.

### Perfil do colaborador (`userProfileCard`)
- Foto, nome, matrícula, cargo, setor, aniversário e esporte paixão.
- Métricas do mês exibido: dias de trabalho, folgas, turnos (abertura,
  intermediário, fechamento), PA, PF, férias e viagem.
- **Clube, Plus (R$) e Qtd. Plus** vêm da planilha **Registros Clube e Plus**
  (abas Clube e Plus), somados **por mês/ano exibido**, casando por matrícula
  ou nome. Linhas de lançamento em lote são creditadas a cada colaborador
  pelo detalhe da observação. Os mesmos valores aparecem nos cartões
  personalizados da tela inicial.
- Lista do mês e calendário (Lista/Mês) com a escala do colaborador.
- Configurações do perfil: foto, cor, setor, esporte paixão, aniversário e
  senha. Em telas grandes o perfil e o banner de Vingadores: Destino ficam
  lado a lado.
- O perfil da **Vitória Rodrigues** é visível somente para o Whatyson, para
  ela mesma, para a Sabrinna e para a Sílvia logados; fica oculto para os
  demais.

### Perfil Convidado
- Perfil de teste, matrícula `00000`, aparece **somente no filtro Todos**,
  depois de todos os usuários, e só é visível para o Whatyson logado e para
  o próprio Convidado.
- Usa a escala da Viviane, tem as mesmas configurações de um perfil normal
  (incluindo trocar o nome) e o banner de Vingadores: Destino liberado, com
  progresso próprio.
- Logado como Convidado, pode ver o perfil dos outros colaboradores, mas
  **não** vê a Lista/Mês da escala deles.
- Não pode publicar avisos, não pode curtir avisos e não pode
  cadastrar/gerenciar Clube ou Plus.

### Capitão do dia
- O modal do Capitão calcula os capitães dentro da própria página, a partir
  dos escalados do dia na aba Backup Atualizado, aplicando as regras da
  Escala Capitão:
  - Horários de segunda a sexta: 11h, 14h, 15h, 16h, 17h, 18h e 19h.
  - Sábado e domingo: capitão o dia todo para os elegíveis.
  - PA e PF nunca são capitão; folga/viagem também não; o gerente (Higor)
    nunca é capitão, mas pode ser PA/PF.
  - Sabrinna, Cássio e Leticia só são capitão quando os três estão
    presentes no mesmo dia, e somente entre 14h e 16h (nunca no fim de
    semana).
  - 11h só abertura; abertura não faz 18h/19h; fechamento não faz 11h,
    16h nem 17h.
  - Rodízio aleatório sem repetir até todos terem ido.
- O sorteio é determinístico pela data (todo mundo vê os mesmos nomes no
  dia), não grava nada na planilha nem no Firebase e pode diferir do
  sorteio da aba Capitão Diário. No celular mostra só capitão por horário;
  em telas grandes, capitão e escalados lado a lado.

### Avisos
- Mural de avisos da equipe, com curtidas. O Convidado não pode curtir nem
  publicar. Não há comentários nos avisos.

### Páginas internas (iframe)
- **Clube e Plus (Registro):** abre `componentes/registros.html` dentro da página.
- **Carga Horária:** abre `componentes/calculadora.html` dentro da página.
- **Vingadores: Destino:** banner no perfil abre a contagem regressiva
  dentro da página, com altura automática.

### Links úteis
Menu com links externos (incluindo as planilhas Links úteis e Planning
2026/2027, que são só links — a aplicação lê apenas duas planilhas como
dados: Projeto Escala e Registros Clube e Plus).

---

## `componentes/registros.html` — Cadastros do Clube & Vendas do Plus

Página de registro e histórico de Clube e Plus, usada dentro do
`vitPerfil.html` (aba Clube e Plus) e também acessível direto.

- **Cabeçalho:** botão **Entrar** (só aparece quando ninguém está logado;
  logado, o botão com nome/Sair não aparece) e o seletor **Cadastros do
  Clube / Vendas do Plus** sempre no cabeçalho, alinhado ao lado do Entrar.
  Em telas pequenas os botões do seletor mostram só o ícone.
- **Cards iniciais:** Feitos Hoje e **Mês da Data** (quantidade de Clube no
  mês, ou valor de Plus no mês com a quantidade de vendas centralizada).
  - No canto superior direito do Mês da Data fica o selo verde de
    **cadastros novos**: quantidade de Clubes do mês que têm link de imagem
    (escondido na aba Plus).
  - Embaixo, **Ver por colaborador** (ranking do mês) e **Cadastro em
    Lote** (lançamento de Clube em lote, para quem tem permissão), do mesmo
    tamanho.
- **Novo cadastro:** formulário com colaborador, código de identificação
  e/ou foto, observação e valor (Plus). Salva na planilha Registros Clube e
  Plus via Apps Script, já com Data/Hora, Mês/Ano e Dia preenchidos.
- **Histórico do dia:** cards menores (2 por linha no celular, 3 em telas
  médias, 4 nas grandes), com foto, código, observação, link do Drive e
  exclusão para quem tem permissão. Registros antigos aparecem no dia
  correto deles.
- **Animações temáticas:** modal de configuração (maior e em duas colunas em
  telas grandes) com perfis de tema em 1 clique (Padrão, Natal, Esportivo e
  perfis salvos, com importar/exportar), barra de progresso de envio/busca,
  animação do topo do card, animação de carregamento e tema global
  publicado na planilha.

### Planilha Registros Clube e Plus
Abas usadas: **Clube**, **Plus**, **Colaboradores** (somente quem está na
aba Backup Atualizado do Projeto Escala), **Contadores**, **Resumo** e a
grade mensal (ex.: **DEZEMBRO**, com total diário e total do mês por
colaborador). O Resumo soma quantidades (não linhas) e se atualiza por
fórmulas. O Apps Script **RegisClubePlus** (`Código.gs`) grava os registros,
atualiza Contadores e a grade mensal, e completa linhas digitadas
manualmente na planilha.

---

## `componentes/calculadora.html` — Calculadora de Ponto & Interjornada

Calculadora de ponto usada na aba Carga Horária: horários de entrada,
intervalo e saída, interjornada e projeções. Os campos de hora são de
digitação direta em HH:MM, com teclado numérico e dois-pontos automáticos.

---

## `componentes/Contagem_Regressiva_-_Vingadores_Destino.html`

Contagem regressiva para a estreia de **Vingadores: Destino (16/12/2026)**,
com guia de filmes/séries para assistir antes e checklist de progresso.

- Dentro do `vitPerfil.html`, aparece como banner no perfil de cada
  colaborador, mostrando **o progresso do dono daquele perfil**.
- Só o dono do perfil (logado) pode marcar/desmarcar filmes; nos outros
  perfis é somente leitura.
- O progresso salva no Firestore, na coleção `marvel_watchlist_progress`,
  um documento por colaborador.

---

## Outras páginas do repositório

- `index.html` — cópia da aplicação (versão do vitPerfil enviada pelo
  Whatyson); a página oficial em uso é o `vitPerfil.html`.
- `componentes/despedidaVit.html` — página de despedida da Vitória ("Até logo, Vitória").
- `vitPerfilTeste.html` — cópia de teste do vitPerfil (inclui o design de
  perfil em teste; o oficial não usa esse design ainda).
- `testeDesign.html` — teste do novo design do perfil, abre direto num
  colaborador para avaliar o visual.
- `testeClaude.html`, `testeClaudeDestino.html`, `testeDestino.html`,
  `testeLogin.html` — cópias/versões de teste da aplicação.

---

## Fontes de dados

| Fonte | Uso |
|---|---|
| Planilha **Projeto Escala**, aba Backup Atualizado | Escala, turnos, folgas, PA/PF e nomes dos colaboradores |
| Planilha **Registros Clube e Plus**, abas Clube e Plus | Clube/Plus mensais do perfil e dos cartões; registros e histórico |
| Firebase/Firestore `colaboradores` | Login, perfis, configurações e permissões |
| Firebase/Firestore `logs_acesso` | Log de acessos por login |
| Firebase/Firestore `painel_avisos` | Avisos da equipe |
| Firebase/Firestore `marvel_watchlist_progress` | Progresso de filmes por colaborador |
| Apps Script **RegisClubePlus** | Gravação dos registros de Clube/Plus na planilha |

## Publicação

Sem build: basta subir os arquivos HTML para a branch `whatyson2-patch-2`.
O GitHub Pages leva cerca de 60 segundos para atualizar; depois disso,
recarregue com **Ctrl+F5** para fugir do cache.
