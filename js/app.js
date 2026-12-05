(() => {
  const CHECKOUT_URL = 'https://tilimcheckout.com/checkout?p=8bb9acb0a964bc863afc273b4e3bcf5e';
  const PROGRESS_STORAGE_KEY = 'modao_quiz_progresso';
  const UTMS_STORAGE_KEY = 'modao_quiz_utms';
  let initiateCheckoutFired = false;

  function saveUtmsFromUrl() {
    try {
      const current = new URLSearchParams(window.location.search);
      const found = {};
      let hasUtm = false;
      current.forEach((value, key) => {
        if (/^utm_/i.test(key)) {
          found[key] = value;
          hasUtm = true;
        }
      });
      if (hasUtm) {
        const existing = getSavedUtms();
        sessionStorage.setItem(UTMS_STORAGE_KEY, JSON.stringify({ ...existing, ...found }));
      }
    } catch {
      // ignora erros de armazenamento
    }
  }

  function getSavedUtms() {
    try {
      const raw = sessionStorage.getItem(UTMS_STORAGE_KEY);
      return raw ? JSON.parse(raw) : {};
    } catch {
      return {};
    }
  }

  saveUtmsFromUrl();

  function buildCheckoutUrl() {
    try {
      const target = new URL(CHECKOUT_URL);
      const savedUtms = getSavedUtms();
      Object.entries(savedUtms).forEach(([key, value]) => {
        if (/^utm_/i.test(key) && !target.searchParams.has(key)) {
          target.searchParams.set(key, value);
        }
      });
      const current = new URLSearchParams(window.location.search);
      current.forEach((value, key) => {
        if (/^utm_/i.test(key)) {
          target.searchParams.set(key, value);
        }
      });
      return target.toString();
    } catch {
      return CHECKOUT_URL;
    }
  }

  // ---------------------------------------------------------------------------
  // Fluxo do quiz (telas nomeadas, na ordem)
  // ---------------------------------------------------------------------------
  // Perguntas que contam na barra de progresso (6 no total: p1, p2, p3, cantores, p5, p6).
  // p5 e p6 ainda serão definidas — quando forem criadas, basta inserir no FLOW.
  const TOTAL_PERGUNTAS = 6;

  const FLOW = [
    'inicio',
    'p1',
    'p2',
    'p3',
    'virada',
    'cantores',
    'carregando',
    'resultado',
    'passos'
  ];

  // Número da pergunta (para a barra de progresso). Telas sem número = sem barra.
  const NUMERO_PERGUNTA = { p1: 1, p2: 2, p3: 3, cantores: 4, p5: 5, p6: 6 };

  // Telas onde a barra de progresso e o "Voltar" NÃO aparecem.
  const SEM_TOPO = ['inicio', 'virada', 'carregando', 'resultado'];

  // ---------------------------------------------------------------------------
  // Estado global
  // ---------------------------------------------------------------------------
  const state = {
    tela: 'inicio',
    answers: {
      p1: '',
      p2: '',
      p3: [],
      cantores: [],
      p5: '',
      p6: ''
    }
  };

  window.quizState = state;

  function saveProgress() {
    try {
      sessionStorage.setItem(
        PROGRESS_STORAGE_KEY,
        JSON.stringify({ tela: state.tela, answers: state.answers })
      );
    } catch {
      // ignora erros de armazenamento
    }
  }

  function restoreProgress() {
    try {
      const raw = sessionStorage.getItem(PROGRESS_STORAGE_KEY);
      if (!raw) return;
      const saved = JSON.parse(raw);
      if (saved && saved.answers && typeof saved.answers === 'object') {
        state.answers = {
          p1: typeof saved.answers.p1 === 'string' ? saved.answers.p1 : '',
          p2: typeof saved.answers.p2 === 'string' ? saved.answers.p2 : '',
          p3: Array.isArray(saved.answers.p3) ? saved.answers.p3 : [],
          cantores: Array.isArray(saved.answers.cantores) ? saved.answers.cantores : [],
          p5: typeof saved.answers.p5 === 'string' ? saved.answers.p5 : '',
          p6: typeof saved.answers.p6 === 'string' ? saved.answers.p6 : ''
        };
      }
      if (saved && typeof saved.tela === 'string' && FLOW.includes(saved.tela)) {
        state.tela = saved.tela;
      }
    } catch {
      // ignora erros de armazenamento
    }
  }

  function saveAnswers() {
    saveProgress();
    try {
      localStorage.setItem('modao_quiz_respostas', JSON.stringify(state.answers));
    } catch {
      // ignora erros de armazenamento
    }
  }

  // ---------------------------------------------------------------------------
  // Conteúdo das perguntas
  // ---------------------------------------------------------------------------
  const PERGUNTAS = {
    p1: {
      titulo: 'Quando toca um modão antigo, o que vem na sua cabeça primeiro?',
      opcoes: [
        'A casa dos meus pais ou dos meus avós',
        'O rádio ligado bem cedinho',
        'Os bailes e as festas na roça',
        'A estrada, com o som ligado',
        'Um amor que marcou a minha vida'
      ],
      resposta: 'Então vamos montar uma coleção que traz isso de volta.'
    },
    p2: {
      titulo: 'Onde você mais ouve música hoje?',
      opcoes: [
        'No carro, pelo pendrive',
        'No celular',
        'Em casa, no som',
        'Um pouco em cada lugar'
      ],
      resposta: 'Funciona em todos esses. São arquivos MP3, que tocam no pendrive, no celular e no computador.'
    },
    p3: {
      titulo: 'E quando bate saudade de uma música, o que acontece?',
      auxiliar: 'Marque tudo que já aconteceu com você.',
      opcoes: [
        'Procuro no YouTube e não acho mais',
        'Acho, mas o som vem ruim, chiando ou cortado',
        'Toca propaganda no meio da música',
        'Preciso de internet, e o meu plano acaba',
        'Já desisti de procurar'
      ]
    }
  };

  // ---------------------------------------------------------------------------
  // Elementos e utilidades
  // ---------------------------------------------------------------------------
  const progEl = document.getElementById('qz-prog');
  if (!progEl) return;
  const voltarEl = document.getElementById('qz-voltar');
  const trilhaEl = progEl.querySelector('.qz-trilha');
  const barraEl = document.getElementById('qz-barra');
  const palcoEl = document.getElementById('qz-palco');

  let artistasCache = null;
  let loadingTimer = null;
  let feedbackTimer = null;

  function esc(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/"/g, '&quot;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  }

  async function loadArtistas() {
    if (artistasCache) return artistasCache;
    try {
      const res = await fetch('/artistas.json');
      artistasCache = await res.json();
    } catch {
      artistasCache = [];
    }
    return artistasCache;
  }

  function getInitials(nome) {
    return nome
      .split(/\s+/)
      .filter((w) => w && w !== '&' && w.length > 1)
      .slice(0, 2)
      .map((w) => w[0].toUpperCase())
      .join('');
  }

  function clearTimers() {
    if (loadingTimer) {
      clearInterval(loadingTimer);
      loadingTimer = null;
    }
    if (feedbackTimer) {
      clearTimeout(feedbackTimer);
      feedbackTimer = null;
    }
  }

  let stickyObserver = null;
  function cleanupStickyBar() {
    if (stickyObserver) {
      stickyObserver.disconnect();
      stickyObserver = null;
    }
    const bar = document.getElementById('qz-barra-fixa');
    if (bar) bar.remove();
    const loadBar = document.getElementById('qz-load-fixo');
    if (loadBar) loadBar.remove();
    const urgenciaBar = document.getElementById('qz-urgencia-faixa');
    if (urgenciaBar) urgenciaBar.remove();
    const col = document.querySelector('.qz-col');
    col?.classList.remove('com-barra-fixa', 'com-faixa-topo');
  }

  // ---------------------------------------------------------------------------
  // Navegação
  // ---------------------------------------------------------------------------
  function updateHeader() {
    const tela = state.tela;
    const semTopo = SEM_TOPO.includes(tela);
    progEl.classList.toggle('oculto', semTopo);
    voltarEl.classList.toggle('oculto', semTopo);

    let pct = 100;
    if (NUMERO_PERGUNTA[tela]) {
      pct = Math.round((NUMERO_PERGUNTA[tela] / TOTAL_PERGUNTAS) * 100);
    }
    barraEl.style.width = `${pct}%`;
    trilhaEl.setAttribute('aria-valuenow', String(pct));
  }

  function goTo(tela) {
    clearTimers();
    cleanupStickyBar();
    state.tela = tela;
    saveProgress();
    updateHeader();
    render();
    window.scrollTo(0, 0);
  }

  function next() {
    const idx = FLOW.indexOf(state.tela);
    if (idx >= 0 && idx < FLOW.length - 1) goTo(FLOW[idx + 1]);
  }

  function back() {
    // Ao voltar, pula telas automáticas (carregando).
    let idx = FLOW.indexOf(state.tela) - 1;
    while (idx > 0 && FLOW[idx] === 'carregando') idx -= 1;
    if (idx >= 0) goTo(FLOW[idx]);
  }

  voltarEl.addEventListener('click', back);

  // ---------------------------------------------------------------------------
  // Telas
  // ---------------------------------------------------------------------------
  function telaInicio() {
    const capas = [
      { src: '/public/cantores/tiao-carreiro-e-pardinho.webp', alt: 'Tião Carreiro & Pardinho' },
      { src: '/public/cantores/chitaozinho-e-xororo.webp', alt: 'Chitãozinho & Xororó' },
      { src: '/public/cantores/milionario-e-jose-rico.webp', alt: 'Milionário & José Rico', centro: true },
      { src: '/public/cantores/leandro-e-leonardo.webp', alt: 'Leandro & Leonardo' },
      { src: '/public/cantores/zeze-di-camargo-e-luciano.webp', alt: 'Zezé Di Camargo & Luciano' }
    ];
    return `
      <section class="qz-tela entra">
        <div class="qz-logo-wrap">
          <img class="qz-logo-img" src="/public/logo.png" alt="Tocaí"
            onerror="this.style.display='none'; this.nextElementSibling.style.display='inline';">
          <span class="subtitulo" style="display:none;">Tocaí</span>
          <p class="texto-pequeno qz-logo-sub">Coleção Modão Raiz</p>
        </div>

        <div class="qz-capas" aria-label="Capas da coleção">
          ${capas.map((c) => `
            <span class="qz-capa ${c.centro ? 'qz-capa-centro' : ''}">
              <img src="${c.src}" alt="${c.alt}" onerror="this.style.display='none';">
            </span>
          `).join('')}
        </div>

        <h1 class="titulo">Monte a sua coleção de modão escolhendo os cantores que você quer</h1>
        <p class="texto">São 6 perguntas rápidas. No final você vê as pastas com os seus cantores, prontas pra baixar.</p>

        <button id="qz-start" type="button" class="qz-cta texto destaque">Começar a montar</button>
        <p class="qz-abaixo-btn texto-pequeno">Leva menos de 1 minuto</p>
      </section>
    `;
  }

  // Escolha única: marca opção (borda verde + ✓) e avança automaticamente após 300ms.
  function telaEscolhaUnica(key) {
    const q = PERGUNTAS[key];
    const atual = state.answers[key];
    const temResposta = Boolean(atual);
    return `
      <section class="qz-tela entra">
        <h1 class="titulo">${q.titulo}</h1>
        <div class="qz-ops" role="radiogroup">
          ${q.opcoes.map((op) => `
            <button type="button" role="radio" aria-checked="${atual === op}"
              class="qz-op texto ${atual === op ? 'selecionada' : ''}" data-val="${esc(op)}">
              <span class="qz-op-txt">${op}</span>
              <span class="qz-op-bola destaque" aria-hidden="true">✓</span>
            </button>
          `).join('')}
        </div>
        <div id="qz-feedback" class="qz-feedback texto ${temResposta ? 'visivel' : ''}" role="status" aria-live="polite">${temResposta ? q.resposta : ''}</div>
      </section>
    `;
  }

  function bindEscolhaUnica(key) {
    const q = PERGUNTAS[key];
    const botoes = Array.from(palcoEl.querySelectorAll('.qz-op'));
    const feedbackEl = document.getElementById('qz-feedback');
    let avancando = false;

    botoes.forEach((btn) => {
      btn.addEventListener('click', () => {
        if (avancando) return;
        avancando = true;

        state.answers[key] = btn.dataset.val;
        saveAnswers();

        botoes.forEach((b) => {
          b.classList.remove('selecionada');
          b.setAttribute('aria-checked', 'false');
          b.disabled = true;
        });
        btn.classList.add('selecionada');
        btn.setAttribute('aria-checked', 'true');

        feedbackEl.textContent = q.resposta;
        feedbackEl.classList.remove('visivel');
        void feedbackEl.offsetWidth;
        feedbackEl.classList.add('visivel');

        feedbackTimer = setTimeout(() => {
          feedbackTimer = null;
          next();
        }, 300);
      });
    });
  }

  // Múltipla escolha: "Continuar" habilitado com pelo menos 1 marcada.
  function telaP3() {
    const q = PERGUNTAS.p3;
    const marcadas = state.answers.p3;
    return `
      <section class="qz-tela entra">
        <h1 class="titulo">${q.titulo}</h1>
        <p class="texto">${q.auxiliar}</p>
        <div class="qz-ops" role="group">
          ${q.opcoes.map((op) => {
            const on = marcadas.includes(op);
            return `
              <button type="button" role="checkbox" aria-checked="${on}"
                class="qz-op qz-op-multi texto ${on ? 'selecionada' : ''}" data-val="${esc(op)}">
                <span class="qz-op-txt">${op}</span>
                <span class="qz-op-caixa destaque" aria-hidden="true">✓</span>
              </button>
            `;
          }).join('')}
        </div>
        <div class="qz-cta-wrap">
          <button id="qz-next-p3" type="button" class="qz-cta texto destaque" ${marcadas.length < 1 ? 'disabled' : ''}>Continuar →</button>
        </div>
      </section>
    `;
  }

  function bindP3() {
    const nextBtn = document.getElementById('qz-next-p3');
    palcoEl.querySelectorAll('.qz-op-multi').forEach((btn) => {
      btn.addEventListener('click', () => {
        const val = btn.dataset.val;
        const lista = state.answers.p3;
        const idx = lista.indexOf(val);
        if (idx >= 0) {
          lista.splice(idx, 1);
        } else {
          lista.push(val);
        }
        const on = idx < 0;
        btn.classList.toggle('selecionada', on);
        btn.setAttribute('aria-checked', String(on));
        nextBtn.disabled = lista.length < 1;
        saveAnswers();
      });
    });
    nextBtn.addEventListener('click', () => {
      if (state.answers.p3.length >= 1) next();
    });
  }

  function telaVirada() {
    const itens = [
      'Músicas em MP3 na melhor qualidade, 320 kbps',
      'Cada cantor na sua pasta',
      'Toca no pendrive, no celular e no computador',
      'Ouve sem internet e sem propaganda',
      'Você recebe o acesso por e-mail e WhatsApp',
      'Pagamento único, sem mensalidade',
      'Baixou, é seu pra sempre'
    ];

    return `
      <section class="qz-tela entra qz-virada">
        <h1 class="titulo">Foi por isso que a gente montou o Modão Raiz</h1>
        <div class="qz-virada-txt texto">
          <p class="destaque">Foi pra isso que a gente montou o Modão Raiz.</p>
          <ul class="qz-virada-lista">
            ${itens.map((txt) => `
              <li><span class="qz-virada-check destaque" aria-hidden="true">✓</span><span>${txt}</span></li>
            `).join('')}
          </ul>
        </div>
        <button id="qz-next-virada" type="button" class="qz-cta texto destaque">Agora escolher os meus cantores</button>
      </section>
    `;
  }

  function normalizeText(str) {
    return String(str)
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase();
  }

  function cantoresBtnLabel(count) {
    return `Continuar (${count} escolhidos) →`;
  }

  function renderArtistasCards(lista) {
    const escolhidos = state.answers.cantores;
    if (!lista.length) {
      return '<div class="qz-busca-vazio texto">Nenhum cantor encontrado com esse nome.</div>';
    }
    return lista.map((art) => {
      const marcado = escolhidos.includes(art.nome);
      return `
        <button type="button" class="qz-artista texto-pequeno ${marcado ? 'selecionado' : ''}" data-nome="${esc(art.nome)}" aria-pressed="${marcado}">
          <span class="qz-artista-foto-wrap">
            <span class="qz-artista-check destaque" aria-hidden="true">✓</span>
            <img class="qz-artista-foto" src="${esc(art.foto)}" alt="${esc(art.nome)}"
              onerror="this.style.display='none'; this.nextElementSibling.style.display='inline';">
            <span class="qz-artista-iniciais subtitulo" style="display:none;">${getInitials(art.nome)}</span>
          </span>
          <span class="qz-artista-nome destaque">${art.nome}</span>
        </button>
      `;
    }).join('');
  }

  function todosSelecionados() {
    const total = (artistasCache || []).length;
    return total > 0 && state.answers.cantores.length >= total;
  }

  function todosBtnLabel() {
    return todosSelecionados()
      ? 'Todos os cantores escolhidos'
      : 'Quero todos os cantores';
  }

  function telaCantores() {
    const lista = artistasCache || [];
    const count = state.answers.cantores.length;
    const allOn = todosSelecionados();

    return `
      <section class="qz-tela entra">
        <h1 class="titulo">Quais cantores não podem faltar na sua coleção?</h1>
        <p class="texto">Toque nas fotos. Pode escolher quantos quiser.</p>

        <div class="qz-busca-wrap">
          <input id="qz-busca-cantor" class="qz-busca texto" type="search"
            placeholder="Procurar cantor pelo nome" aria-label="Procurar cantor pelo nome">
        </div>

        <button id="qz-todos-cantores" type="button" class="qz-todos-btn texto destaque ${allOn ? 'ativo' : ''}" aria-pressed="${allOn}">
          <span class="qz-todos-box" aria-hidden="true">✓</span>
          <span id="qz-todos-txt">${todosBtnLabel()}</span>
        </button>

        <div id="qz-grid-cantores" class="qz-artistas">
          ${renderArtistasCards(lista)}
        </div>

        <div class="qz-cta-wrap">
          <button id="qz-next-cantores" type="button" class="qz-cta texto destaque" ${count < 1 ? 'disabled' : ''}>
            ${cantoresBtnLabel(count)}
          </button>
        </div>
      </section>
    `;
  }

  function bindCantores() {
    const gridEl = document.getElementById('qz-grid-cantores');
    const buscaEl = document.getElementById('qz-busca-cantor');
    const todosBtn = document.getElementById('qz-todos-cantores');
    const todosTxt = document.getElementById('qz-todos-txt');
    const nextBtn = document.getElementById('qz-next-cantores');

    function syncButtons() {
      const count = state.answers.cantores.length;
      const allOn = todosSelecionados();
      todosTxt.textContent = todosBtnLabel();
      todosBtn.classList.toggle('ativo', allOn);
      todosBtn.setAttribute('aria-pressed', String(allOn));
      nextBtn.textContent = cantoresBtnLabel(count);
      nextBtn.disabled = count < 1;
    }

    function bindCards() {
      gridEl.querySelectorAll('.qz-artista').forEach((btn) => {
        btn.addEventListener('click', () => {
          const nome = btn.dataset.nome;
          const lista = state.answers.cantores;
          const idx = lista.indexOf(nome);
          if (idx >= 0) {
            lista.splice(idx, 1);
          } else {
            lista.push(nome);
          }
          const on = idx < 0;
          btn.classList.toggle('selecionado', on);
          btn.setAttribute('aria-pressed', String(on));
          syncButtons();
          saveAnswers();
        });
      });
    }

    todosBtn.addEventListener('click', () => {
      if (todosSelecionados()) {
        state.answers.cantores = [];
      } else {
        state.answers.cantores = (artistasCache || []).map((a) => a.nome);
      }
      const allOn = todosSelecionados();
      gridEl.querySelectorAll('.qz-artista').forEach((btn) => {
        btn.classList.toggle('selecionado', allOn);
        btn.setAttribute('aria-pressed', String(allOn));
      });
      syncButtons();
      saveAnswers();
    });

    bindCards();

    buscaEl.addEventListener('input', () => {
      const q = normalizeText(buscaEl.value.trim());
      const filtrados = (artistasCache || []).filter((art) =>
        !q || normalizeText(art.nome).includes(q)
      );
      gridEl.innerHTML = renderArtistasCards(filtrados);
      bindCards();
    });

    nextBtn.addEventListener('click', () => {
      if (state.answers.cantores.length >= 1) next();
    });
  }

  function pastaYellowSvg() {
    return `
      <svg viewBox="0 0 24 20" fill="none" aria-hidden="true">
        <path d="M1.5 3.5C1.5 2.4 2.4 1.5 3.5 1.5H9L11 4H20.5C21.6 4 22.5 4.9 22.5 6V16.5C22.5 17.6 21.6 18.5 20.5 18.5H3.5C2.4 18.5 1.5 17.6 1.5 16.5V3.5Z" fill="#D99B26"/>
        <path d="M1.5 6H22.5V16.5C22.5 17.6 21.6 18.5 20.5 18.5H3.5C2.4 18.5 1.5 17.6 1.5 16.5V6Z" fill="#F4C44E"/>
      </svg>
    `;
  }

  function telaCarregando() {
    const { cantores } = state.answers;
    const listaCantores = cantores.length ? cantores : ['Tião Carreiro & Pardinho'];
    const mapaArtistas = new Map((artistasCache || []).map((a) => [a.nome, a]));
    const folderSvg = pastaYellowSvg();

    const allOn = todosSelecionados();

    return `
      <section class="qz-tela entra">
        <h1 class="titulo">Separando seus modões...</h1>
        ${allOn ? '<p class="texto">Separamos a coleção completa de todos os cantores pra você.</p>' : ''}

        <div class="qz-load-prog">
          <div class="qz-load-trilha" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0">
            <div id="qz-load-barra" class="qz-load-barra"></div>
          </div>
          <span id="qz-load-pct" class="qz-load-pct texto-pequeno">0%</span>
          <p id="qz-load-status" class="qz-load-status texto-pequeno">Separando as músicas...</p>
        </div>

        <div id="qz-load-grid" class="qz-pastas-grid qz-load-grid" aria-label="Pastas dos cantores escolhidos">
          ${listaCantores.map((nome, idx) => {
            const info = mapaArtistas.get(nome);
            const foto = info && info.foto ? info.foto : '';
            return `
              <div class="qz-pasta-card oculto" data-card-idx="${idx}">
                <div class="qz-pasta-foto-wrap">
                  ${foto ? `<img class="qz-pasta-foto" src="${esc(foto)}" alt="${esc(nome)}" onerror="this.style.display='none'; this.nextElementSibling.style.display='inline';">` : ''}
                  <span class="qz-pasta-iniciais subtitulo" style="${foto ? 'display:none;' : ''}">${getInitials(nome)}</span>
                  <span class="qz-pasta-check destaque" aria-hidden="true">✓</span>
                  <span class="qz-pasta-badge" aria-hidden="true">${folderSvg}</span>
                </div>
                <span class="texto destaque">${esc(nome)}</span>
                <span class="texto-pequeno">Coleção completa</span>
              </div>
            `;
          }).join('')}

          <div id="qz-load-bonus" class="qz-pasta-bonus oculto">
            <strong class="subtitulo">E não para por aí</strong>
            <p class="texto">Todos os outros cantores da coleção também vêm junto. São mais de 7.000 modões.</p>
          </div>
        </div>
      </section>
    `;
  }

  function startCarregando() {
    const barraElLoad = document.getElementById('qz-load-barra');
    const trilhaElLoad = barraElLoad.parentElement;
    const pctEl = document.getElementById('qz-load-pct');
    const statusEl = document.getElementById('qz-load-status');
    const cards = Array.from(palcoEl.querySelectorAll('#qz-load-grid .qz-pasta-card'));
    const bonusCard = document.getElementById('qz-load-bonus');

    const loadFixo = document.createElement('div');
    loadFixo.id = 'qz-load-fixo';
    loadFixo.className = 'qz-load-fixo';
    loadFixo.innerHTML = `
      <div class="qz-load-fixo-inner">
        <button id="qz-ver-modoes" type="button" class="qz-load-fixo-btn">Quero meus modões</button>
      </div>
    `;
    document.body.appendChild(loadFixo);
    document.getElementById('qz-ver-modoes').addEventListener('click', next);

    let pct = 0;
    const totalMs = 5000;
    const tickMs = 50;
    const stepPct = 100 / (totalMs / tickMs);
    let shownCount = 0;

    loadingTimer = setInterval(() => {
      pct = Math.min(100, pct + stepPct);
      const rounded = Math.round(pct);
      barraElLoad.style.width = `${pct}%`;
      trilhaElLoad.setAttribute('aria-valuenow', String(rounded));
      pctEl.textContent = `${rounded}%`;

      if (pct >= 40 && pct < 100) {
        statusEl.textContent = 'Organizando as pastas por cantor...';
      }

      const targetShown = Math.min(cards.length, Math.floor((pct / 95) * cards.length));
      while (shownCount < targetShown) {
        const card = cards[shownCount];
        card.classList.remove('oculto');
        card.classList.add('aparece');
        shownCount += 1;
      }

      if (pct >= 100) {
        clearInterval(loadingTimer);
        loadingTimer = null;
        statusEl.textContent = 'Tudo pronto!';
        cards.forEach((c) => {
          if (c.classList.contains('oculto')) {
            c.classList.remove('oculto');
            c.classList.add('aparece');
          }
        });
        bonusCard.classList.remove('oculto');
        bonusCard.classList.add('aparece');
        loadFixo.classList.add('visivel');
      }
    }, tickMs);
  }

  function telaResultado() {
    const { cantores } = state.answers;
    const mapaArtistas = new Map((artistasCache || []).map((a) => [a.nome, a]));
    const lista = cantores.length ? cantores : ['Tião Carreiro & Pardinho'];
    const escolhidos = lista.slice(0, 5);
    const meioIdx = Math.floor(escolhidos.length / 2);

    const faqs = [
      {
        p: 'É pendrive físico?',
        r: 'Não. Você recebe as músicas pelo link, baixa e passa pro seu pendrive, celular ou computador.'
      },
      {
        p: 'Toca no rádio do carro?',
        r: 'Toca, sim. São arquivos MP3. Se o rádio não ler o pendrive, formate o pendrive em FAT32 que resolve.'
      },
      {
        p: 'Preciso baixar uma por uma?',
        r: 'Não precisa. Dá pra baixar tudo de uma vez.'
      },
      {
        p: 'Tem mensalidade?',
        r: 'Não tem. Você paga uma vez e as músicas ficam com você.'
      },
      {
        p: 'Dá pra dar de presente?',
        r: 'Dá, sim. É só passar as músicas pro pendrive e entregar.'
      }
    ];

    return `
      <section class="qz-tela qz-oferta-tela entra">
        <div class="qz-oferta-topo">
          <h1 class="titulo qz-oferta-h1">Pronto! Seus modões já estão separados</h1>
          <p class="texto qz-oferta-sub">A coleção completa de cada cantor que você escolheu, organizada em pastas, pra ouvir no celular, no pendrive ou no computador.</p>
          <span class="qz-oferta-selo texto destaque">Pagamento único, sem mensalidade</span>

          <div class="qz-capas" aria-label="Cantores da sua coleção">
            ${escolhidos.map((nome, idx) => {
              const info = mapaArtistas.get(nome);
              const foto = info && info.foto ? info.foto : '';
              return `
                <span class="qz-capa ${idx === meioIdx ? 'qz-capa-centro' : ''}">
                  ${foto ? `<img src="${esc(foto)}" alt="${esc(nome)}" onerror="this.style.display='none';">` : ''}
                </span>
              `;
            }).join('')}
          </div>

          <button id="qz-ir-preco" type="button" class="qz-cta texto destaque qz-scroll-preco">QUERO MEUS MODÕES</button>
        </div>

        <div class="qz-secao">
          <h2 class="titulo">O que chega pra você</h2>
          <div class="qz-selos">
            <div class="qz-selo-item texto">
              <span class="qz-selo-ico" aria-hidden="true">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
                  <path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/>
                </svg>
              </span>
              <span>Os modões com som limpo, em MP3 de 320 kbps, sem aquele chiado das músicas que sobraram no YouTube.</span>
            </div>
            <div class="qz-selo-item texto">
              <span class="qz-selo-ico" aria-hidden="true">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
                  <path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/>
                </svg>
              </span>
              <span>Cada cantor na sua própria pasta. É só abrir e achar quem você quer ouvir.</span>
            </div>
            <div class="qz-selo-item texto">
              <span class="qz-selo-ico" aria-hidden="true">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
                  <line x1="1" y1="1" x2="23" y2="23"/><path d="M16.72 11.06A10.94 10.94 0 0 1 19 12.55"/><path d="M5 12.55a10.94 10.94 0 0 1 5.17-2.39"/><path d="M10.71 5.05A16 16 0 0 1 22.58 9"/><path d="M1.42 9a15.91 15.91 0 0 1 4.7-2.88"/><path d="M8.53 16.11a6 6 0 0 1 6.95 0"/><line x1="12" y1="20" x2="12.01" y2="20"/>
                </svg>
              </span>
              <span>Baixou uma vez, ouve quando quiser: no carro, em casa ou na roça, até sem internet.</span>
            </div>
            <div class="qz-selo-item texto">
              <span class="qz-selo-ico" aria-hidden="true">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
                  <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/>
                </svg>
              </span>
              <span>Tudo vem de uma vez só, sem precisar baixar música por música.</span>
            </div>
          </div>
        </div>

        <button type="button" class="qz-cta texto destaque qz-scroll-preco">QUERO MEUS MODÕES →</button>

        <div class="qz-secao">
          <h2 class="titulo">Pronto pra ouvir em 2 minutos</h2>
          <div class="qz-entrega-preview">
            <div class="qz-entrega-dupla">
              <div class="qz-entrega-item">
                <img class="qz-entrega-img" src="/public/whatsapp-entrega.webp" alt="Entrega no WhatsApp">
                <p class="texto-pequeno qz-entrega-leg">No WhatsApp</p>
              </div>
              <div class="qz-entrega-item">
                <img class="qz-entrega-img" src="/public/email-entrega.webp" alt="Entrega no e-mail">
                <p class="texto-pequeno qz-entrega-leg">No e-mail</p>
              </div>
            </div>
            <p class="texto-pequeno qz-entrega-leg">Chega nos dois, na hora, depois do Pix.</p>
          </div>
          <div class="qz-timeline">
            <div class="qz-timeline-item">
              <span class="qz-timeline-num texto destaque">1</span>
              <div class="qz-timeline-txt">
                <strong class="texto destaque">Finalize o pedido</strong>
                <span class="texto-pequeno">Pelo Pix.</span>
              </div>
            </div>
            <div class="qz-timeline-item">
              <span class="qz-timeline-num texto destaque">2</span>
              <div class="qz-timeline-txt">
                <strong class="texto destaque">Receba no e-mail e no WhatsApp</strong>
                <span class="texto-pequeno">O link chega na mesma hora.</span>
              </div>
            </div>
            <div class="qz-timeline-item">
              <span class="qz-timeline-num texto destaque">3</span>
              <div class="qz-timeline-txt">
                <strong class="texto destaque">Baixe suas pastas</strong>
                <span class="texto-pequeno">Cada cantor numa pasta separada.</span>
              </div>
            </div>
            <div class="qz-timeline-item">
              <span class="qz-timeline-num texto destaque">4</span>
              <div class="qz-timeline-txt">
                <strong class="texto destaque">Coloque pra tocar</strong>
                <span class="texto-pequeno">No celular, no pendrive ou no computador.</span>
              </div>
            </div>
          </div>
          <button type="button" class="qz-cta texto destaque qz-scroll-preco">QUERO MEUS MODÕES</button>
        </div>

        <div id="qz-preco-card" class="qz-preco-card">
          <div class="qz-preco-topo texto destaque">COLEÇÃO MODÃO RAIZ COMPLETA</div>
          <div class="qz-preco-corpo">
            <div class="qz-preco-linha">
              <span class="preco qz-preco-cifrao">R$</span>
              <strong class="preco qz-preco-num">29</strong>
              <span class="preco qz-preco-centavos">,90</span>
            </div>
            <span class="texto-pequeno">Pagamento único. Sem mensalidade.</span>
            <ul class="qz-preco-itens">
              <li class="texto"><span class="qz-preco-check destaque" aria-hidden="true">✓</span><span>Coleção completa dos seus cantores</span></li>
              <li class="texto"><span class="qz-preco-check destaque" aria-hidden="true">✓</span><span>Mais de 7.000 modões de todos os cantores</span></li>
              <li class="texto"><span class="qz-preco-check destaque" aria-hidden="true">✓</span><span>Som limpo em MP3 de 320 kbps</span></li>
              <li class="texto"><span class="qz-preco-check destaque" aria-hidden="true">✓</span><span>Baixou, é seu pra sempre</span></li>
              <li class="texto"><span class="qz-preco-check destaque" aria-hidden="true">✓</span><span>Chega no seu e-mail e no WhatsApp</span></li>
            </ul>
            <a href="${buildCheckoutUrl()}" class="qz-cta qz-preco-cta texto destaque">QUERO MEUS MODÕES</a>
            <p class="texto-pequeno">🔒 Pagamento seguro no Pix</p>
          </div>
        </div>

        <div class="qz-garantia">
          <svg class="qz-garantia-escudo" viewBox="0 0 80 88" fill="none" aria-hidden="true">
            <path d="M40 4L8 17V41C8 61.5 21.8 78.2 40 84C58.2 78.2 72 61.5 72 41V17L40 4Z" fill="#4A2C14" stroke="#C8A24A" stroke-width="4" stroke-linejoin="round"/>
            <polyline points="26 44 36 54 55 34" stroke="#FFFFFF" stroke-width="5.5" stroke-linecap="round" stroke-linejoin="round"/>
          </svg>
          <h3 class="subtitulo">Garantia de 30 dias</h3>
          <p class="texto">Você compra, baixa e escuta com calma. Se em até 30 dias achar que não valeu a pena, é só pedir que devolvemos todo o seu dinheiro.</p>
        </div>

        <div class="qz-secao">
          <h2 class="titulo">Perguntas frequentes</h2>
          <div class="qz-faq">
            ${faqs.map((item) => `
              <div class="qz-faq-item">
                <button type="button" class="qz-faq-btn texto destaque" aria-expanded="false">
                  <span>${item.p}</span>
                  <span class="qz-faq-sinal subtitulo" aria-hidden="true">+</span>
                </button>
                <div class="qz-faq-resp texto">${item.r}</div>
              </div>
            `).join('')}
          </div>
        </div>
      </section>
    `;
  }

  function bindResultado() {
    const urgencia = document.createElement('div');
    urgencia.id = 'qz-urgencia-faixa';
    urgencia.className = 'qz-urgencia-faixa';
    urgencia.textContent = 'Sua seleção fica guardada só até hoje às 23h59';
    document.body.prepend(urgencia);
    document.querySelector('.qz-col')?.classList.add('com-faixa-topo');

    const precoCard = document.getElementById('qz-preco-card');
    const scrollParaPreco = () => {
      if (precoCard) {
        precoCard.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    };

    const faqItems = Array.from(palcoEl.querySelectorAll('.qz-faq-item'));
    faqItems.forEach((item) => {
      const btn = item.querySelector('.qz-faq-btn');
      btn.addEventListener('click', () => {
        const estavaAberto = item.classList.contains('aberto');
        faqItems.forEach((other) => {
          other.classList.remove('aberto');
          other.querySelector('.qz-faq-btn').setAttribute('aria-expanded', 'false');
        });
        if (!estavaAberto) {
          item.classList.add('aberto');
          btn.setAttribute('aria-expanded', 'true');
        }
      });
    });

    if (precoCard) {
      const bar = document.createElement('div');
      bar.id = 'qz-barra-fixa';
      bar.className = 'qz-barra-fixa';
      bar.innerHTML = `
        <div class="qz-barra-fixa-inner">
          <div class="qz-preco-linha">
            <span class="preco qz-preco-cifrao">R$</span>
            <strong class="preco qz-preco-num">29</strong>
            <span class="preco qz-preco-centavos">,90</span>
          </div>
          <button type="button" class="qz-cta texto destaque qz-scroll-preco">QUERO MEUS MODÕES</button>
        </div>
      `;
      document.body.appendChild(bar);
      document.querySelector('.qz-col')?.classList.add('com-barra-fixa');

      const updateBar = () => {
        const rect = precoCard.getBoundingClientRect();
        bar.classList.toggle('visivel', rect.bottom < 0);
      };

      if ('IntersectionObserver' in window) {
        stickyObserver = new IntersectionObserver(updateBar, { threshold: 0 });
        stickyObserver.observe(precoCard);
      } else {
        window.addEventListener('scroll', updateBar, { passive: true });
      }
    }

    document.querySelectorAll('.qz-scroll-preco').forEach((btn) => {
      btn.addEventListener('click', scrollParaPreco);
    });

    const checkoutBtn = document.querySelector('.qz-preco-cta');
    if (checkoutBtn) {
      checkoutBtn.addEventListener('click', () => {
        if (initiateCheckoutFired) return;
        initiateCheckoutFired = true;
        if (typeof window.fbq === 'function') {
          window.fbq('track', 'InitiateCheckout');
        }
      });
    }
  }

  function telaPassos() {
    return `
      <section class="qz-tela entra">
        <h1 class="qz-h1">Olha como é simples usar o Modão Raiz Oficial</h1>

        <div class="qz-passos">
          <div class="qz-p">
            <span class="qz-p-tag">PASSO 1 DE 4</span>
            <strong>Acesse sua área no celular</strong>
            <div class="cel mini"><div class="cel-corpo">Tela 1. Acesso e biblioteca</div></div>
          </div>
          <div class="qz-p">
            <span class="qz-p-tag">PASSO 2 DE 4</span>
            <strong>Abra a pasta do cantor que você quer</strong>
            <div class="cel mini"><div class="cel-corpo">Tela 2. Pastas por cantor</div></div>
          </div>
          <div class="qz-p">
            <span class="qz-p-tag">PASSO 3 DE 4</span>
            <strong>Baixe as músicas em MP3</strong>
            <div class="cel mini"><div class="cel-corpo">Tela 3. Download</div></div>
          </div>
          <div class="qz-p">
            <span class="qz-p-tag">PASSO 4 DE 4</span>
            <strong>Passe pro pendrive ou ouça no celular, sem internet</strong>
            <div class="cel">
              <div class="cel-topo"><span>Modão Raiz Oficial</span><span>Liberado</span></div>
              <div class="cel-corpo">
                <div class="cel-doc">
                  <strong>COLEÇÃO LIBERADA</strong>
                  <span>Pastas separadas por cantor</span>
                </div>
                <span class="cel-selo">✓ Pronto para ouvir</span>
              </div>
            </div>
          </div>
        </div>

        <p class="qz-unico">Acesso imediato. Pagamento único. Sem mensalidade.</p>
        <a id="qz-ir" href="/oferta.html" class="qz-cta">Quero acessar agora →</a>
      </section>
    `;
  }

  // ---------------------------------------------------------------------------
  // Render
  // ---------------------------------------------------------------------------
  async function render() {
    const tela = state.tela;
    if ((tela === 'inicio' || tela === 'cantores' || tela === 'carregando' || tela === 'resultado') && !artistasCache) {
      await loadArtistas();
    }

    switch (tela) {
      case 'inicio':
        palcoEl.innerHTML = telaInicio();
        document.getElementById('qz-start').addEventListener('click', next);
        break;
      case 'p1':
      case 'p2':
        palcoEl.innerHTML = telaEscolhaUnica(tela);
        bindEscolhaUnica(tela);
        break;
      case 'p3':
        palcoEl.innerHTML = telaP3();
        bindP3();
        break;
      case 'virada':
        palcoEl.innerHTML = telaVirada();
        document.getElementById('qz-next-virada').addEventListener('click', next);
        break;
      case 'cantores':
        palcoEl.innerHTML = telaCantores();
        bindCantores();
        break;
      case 'carregando':
        palcoEl.innerHTML = telaCarregando();
        startCarregando();
        break;
      case 'resultado':
        palcoEl.innerHTML = telaResultado();
        bindResultado();
        break;
      case 'passos':
        palcoEl.innerHTML = telaPassos();
        break;
    }
  }

  restoreProgress();
  updateHeader();
  render();
})();

(() => {
  // Carousels with dot indicators
  document.querySelectorAll('.carrossel-wrap').forEach((wrap) => {
    const track = wrap.querySelector('.carrossel');
    const slides = Array.from(wrap.querySelectorAll('.slide'));
    const dotsBox = wrap.querySelector('.dots');
    if (!track || !slides.length || !dotsBox) return;

    dotsBox.innerHTML = slides
      .map((_, i) => `<button type="button" class="dot ${i === 0 ? 'ativo' : ''}" aria-label="Slide ${i + 1}"></button>`)
      .join('');

    const dots = Array.from(dotsBox.querySelectorAll('.dot'));

    dots.forEach((dot, idx) => {
      dot.addEventListener('click', () => {
        slides[idx].scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
      });
    });

    track.addEventListener('scroll', () => {
      const center = track.scrollLeft + track.clientWidth / 2;
      let activeIdx = 0;
      let minDist = Infinity;
      slides.forEach((slide, idx) => {
        const slideCenter = slide.offsetLeft + slide.offsetWidth / 2;
        const dist = Math.abs(center - slideCenter);
        if (dist < minDist) {
          minDist = dist;
          activeIdx = idx;
        }
      });
      dots.forEach((d, i) => d.classList.toggle('ativo', i === activeIdx));
    });
  });

  // Interactive Catalog Search
  const CATALOG = [
    { nome: 'Clássicos da Viola Caipira', qtd: '320 faixas', tags: 'viola clássicos' },
    { nome: 'Modão Raiz Anos 80 e 90', qtd: '240 faixas', tags: 'clássicos raiz' },
    { nome: 'Seleção Churrasco & Boteco', qtd: '180 faixas', tags: 'churrasco boteco' },
    { nome: 'Modão Apaixonado & Sofrência', qtd: '160 faixas', tags: 'apaixonado clássicos' },
    { nome: 'Pegando a Estrada (Pendrive)', qtd: '140 faixas', tags: 'estrada carro' },
    { nome: 'Duplas Lendárias da Viola', qtd: '110 faixas', tags: 'viola clássicos' },
    { nome: 'Modas de Fazenda & Roça', qtd: '95 faixas', tags: 'viola churrasco' },
    { nome: 'Coletânea Especial Fim de Semana', qtd: '120 faixas', tags: 'churrasco' }
  ];

  const buscaInput = document.getElementById('busca-input');
  const buscaLimpar = document.getElementById('busca-limpar');
  const buscaLista = document.getElementById('busca-lista');
  const buscaContador = document.getElementById('busca-contador');

  function renderCatalog(term) {
    const q = term.trim().toLowerCase();
    const filtered = CATALOG.filter((item) =>
      !q || item.nome.toLowerCase().includes(q) || item.tags.toLowerCase().includes(q)
    );
    buscaContador.textContent = `TEM NO ACERVO · ${filtered.length} ${filtered.length === 1 ? 'seleção' : 'seleções'}`;
    if (!filtered.length) {
      buscaLista.innerHTML = `<div class="busca-item"><span>Nenhuma seleção encontrada para "${term}"</span></div>`;
      return;
    }
    buscaLista.innerHTML = filtered
      .map((item) => `<div class="busca-item"><span>${item.nome}</span><span>${item.qtd}</span></div>`)
      .join('');
  }

  if (buscaInput && buscaLista) {
    renderCatalog('');
    buscaInput.addEventListener('input', () => renderCatalog(buscaInput.value));
    buscaLimpar.addEventListener('click', () => {
      buscaInput.value = '';
      renderCatalog('');
      buscaInput.focus();
    });
    document.querySelectorAll('.chip').forEach((chip) => {
      chip.addEventListener('click', () => {
        buscaInput.value = chip.dataset.chip;
        renderCatalog(buscaInput.value);
      });
    });
  }

  // Single-open FAQ Accordion
  const faqItems = Array.from(document.querySelectorAll('.faq-item'));
  faqItems.forEach((item) => {
    const btn = item.querySelector('.faq-btn');
    btn.addEventListener('click', () => {
      const wasOpen = item.classList.contains('aberto');
      faqItems.forEach((other) => other.classList.remove('aberto'));
      if (!wasOpen) item.classList.add('aberto');
    });
  });
})();
