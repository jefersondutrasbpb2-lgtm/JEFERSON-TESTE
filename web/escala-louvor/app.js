/*
 * Interface da Escala do Louvor.
 *
 * Telas: Início (visão geral), Escala, Agenda, Disponibilidade, Músicas e Equipe.
 * No celular, barra inferior; no computador, menu lateral. Ajustes não aparece
 * no menu, mas continua no endereço #ajustes. Toda edição abre num painel (que sobe da base no celular);
 * exclusões e mudanças grandes podem ser desfeitas pelo aviso no rodapé. O estado inteiro mora em `state`; cada
 * alteração passa por `mudou()`, que salva no navegador e, quando a página roda
 * no site da igreja (com servidor.js e api.php), também no servidor. A lógica
 * fica em engine.js.
 */
(function () {
  "use strict";

  const E = window.EscalaEngine;
  const D = window.EscalaDados;
  const TELAS = [
    { id: "inicio", nome: "Painel", icone: "inicio" },
    { id: "escala", nome: "Escala", icone: "escala" },
    { id: "agenda", nome: "Agenda", icone: "agenda" },
    { id: "disponibilidade", nome: "Disponibilidade", icone: "certo" },
    { id: "musicas", nome: "Músicas", icone: "musica" },
    { id: "equipe", nome: "Equipe", icone: "pessoas" },
    { id: "ajustes", nome: "Ajustes", icone: "ajustes" },
    { id: "louvores", nome: "Louvores", icone: "musica" }, // lista para compartilhar (link sem os menus)
    { id: "guia", nome: "Guia visual", icone: "lista" }, // design system: tokens e componentes (fora do menu)
    // Telas do integrante (quem não é da liderança, ou a liderança em "Ver como integrante").
    { id: "meu", nome: "Início", icone: "inicio" },
    { id: "servir", nome: "Escala", icone: "escala" },
    { id: "mais", nome: "Mais", icone: "menu" },
    { id: "historico", nome: "Histórico", icone: "relogio" },
  ];
  const NAV_INTEGRANTE = [["meu", "Início", "inicio"], ["disponibilidade", "Disponível", "certo"], ["servir", "Escala", "escala"], ["musicas", "Músicas", "musica"], ["mais", "Mais", "menu"]];
  const NAV_LATERAL = ["inicio", "escala", "agenda", "disponibilidade", "musicas", "equipe"];
  const NAV_CELULAR = ["inicio", "escala", "agenda", "musicas", "mais"]; // equipe, disponibilidade e ajustes: na tela Mais
  const MOBILE = "(max-width: 759px)";

  let state = null;
  const ui = {
    tela: "inicio", ultimaTela: null, escalaId: null, ordemDe: {}, busca: "", filtro: "todas", coordena: true, resposta: null,
    agendaMes: null, agendaDia: null, agendaModo: "mes", abertos: new Set(), fechados: new Set(), somenteLeitura: false, instalar: null, tema: "",
    louvoresDias: 30, louvoresFiltro: "todos", louvoresBusca: "",
    filtrosEscolha: {}, uso: "todas", ordemMusicas: "padrao", equipeFuncao: "", equipeSituacao: "todos", agendaFuncao: "",
  };

  /** Tela e opções do endereço: "#louvores?dias=60" → { tela: "louvores", dias: 60 }. */
  function lerHash() {
    const [tela, consulta] = location.hash.slice(1).split("?");
    const dias = Number(new URLSearchParams(consulta || "").get("dias"));
    return { tela, dias: PERIODOS_LOUVORES.some((p) => p.dias === dias) ? dias : 0 };
  }

  /* ------------------------------------------------------------ util */

  function h(tag, attrs, ...filhos) {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v === null || v === undefined || v === false) continue;
      if (k.startsWith("on") && typeof v === "function") el.addEventListener(k.slice(2).toLowerCase(), v);
      else if (k === "class") el.className = v;
      else if (k === "value") el.value = v;
      else if (k === "checked") el.checked = !!v;
      else el.setAttribute(k, v === true ? "" : v);
    }
    for (const f of filhos.flat(Infinity)) {
      if (f === null || f === undefined || f === false || f === "") continue;
      el.append(f instanceof Node ? f : document.createTextNode(String(f)));
    }
    return el;
  }

  // Ícones Lucide (lucide.dev, licença ISC), só os traços.
  const ICONES = {
    arquivo: "<rect width=\"20\" height=\"5\" x=\"2\" y=\"3\" rx=\"1\" /><path d=\"M4 8v11a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8\" /><path d=\"M10 12h4\" />",
    inicio: "<path d=\"M15 21v-8a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v8\" /><path d=\"M3 10a2 2 0 0 1 .709-1.528l7-5.999a2 2 0 0 1 2.582 0l7 5.999A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z\" />",
    escala: "<path d=\"M8 2v4\" /><path d=\"M16 2v4\" /><rect width=\"18\" height=\"18\" x=\"3\" y=\"4\" rx=\"2\" /><path d=\"M3 10h18\" /><path d=\"m9 16 2 2 4-4\" />",
    agenda: "<path d=\"M8 2v4\" /><path d=\"M16 2v4\" /><rect width=\"18\" height=\"18\" x=\"3\" y=\"4\" rx=\"2\" /><path d=\"M3 10h18\" /><path d=\"M8 14h.01\" /><path d=\"M12 14h.01\" /><path d=\"M16 14h.01\" /><path d=\"M8 18h.01\" /><path d=\"M12 18h.01\" /><path d=\"M16 18h.01\" />",
    musica: "<path d=\"M9 18V5l12-2v13\" /><circle cx=\"6\" cy=\"18\" r=\"3\" /><circle cx=\"18\" cy=\"16\" r=\"3\" />",
    pessoas: "<path d=\"M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2\" /><circle cx=\"9\" cy=\"7\" r=\"4\" /><path d=\"M22 21v-2a4 4 0 0 0-3-3.87\" /><path d=\"M16 3.13a4 4 0 0 1 0 7.75\" />",
    ajustes: "<path d=\"M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z\" /><circle cx=\"12\" cy=\"12\" r=\"3\" />",
    menu: "<circle cx=\"12\" cy=\"12\" r=\"1\" /><circle cx=\"19\" cy=\"12\" r=\"1\" /><circle cx=\"5\" cy=\"12\" r=\"1\" />",
    mais: "<path d=\"M5 12h14\" /><path d=\"M12 5v14\" />",
    opcoes: "<circle cx=\"12\" cy=\"12\" r=\"1\" /><circle cx=\"12\" cy=\"5\" r=\"1\" /><circle cx=\"12\" cy=\"19\" r=\"1\" />",
    enviar: "<path d=\"M14.536 21.686a.5.5 0 0 0 .937-.024l6.5-19a.496.496 0 0 0-.635-.635l-19 6.5a.5.5 0 0 0-.024.937l7.93 3.18a2 2 0 0 1 1.112 1.11z\" /><path d=\"m21.854 2.147-10.94 10.939\" />",
    sortear: "<path d=\"m18 14 4 4-4 4\" /><path d=\"m18 2 4 4-4 4\" /><path d=\"M2 18h1.973a4 4 0 0 0 3.3-1.7l5.454-8.6a4 4 0 0 1 3.3-1.7H22\" /><path d=\"M2 6h1.972a4 4 0 0 1 3.6 2.2\" /><path d=\"M22 18h-6.041a4 4 0 0 1-3.3-1.8l-.359-.45\" />",
    pino: "<path d=\"M12 17v5\" /><path d=\"M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 1z\" />",
    fechar: "<path d=\"M18 6 6 18\" /><path d=\"m6 6 12 12\" />",
    cima: "<path d=\"m18 15-6-6-6 6\" />",
    baixo: "<path d=\"m6 9 6 6 6-6\" />",
    esq: "<path d=\"m15 18-6-6 6-6\" />",
    dir: "<path d=\"m9 18 6-6-6-6\" />",
    busca: "<circle cx=\"11\" cy=\"11\" r=\"8\" /><path d=\"m21 21-4.3-4.3\" />",
    play: "<circle cx=\"12\" cy=\"12\" r=\"10\" /><polygon points=\"10 8 16 12 10 16 10 8\" />",
    lixo: "<path d=\"M3 6h18\" /><path d=\"M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6\" /><path d=\"M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2\" /><line x1=\"10\" x2=\"10\" y1=\"11\" y2=\"17\" /><line x1=\"14\" x2=\"14\" y1=\"11\" y2=\"17\" />",
    copiar: "<rect width=\"14\" height=\"14\" x=\"8\" y=\"8\" rx=\"2\" ry=\"2\" /><path d=\"M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2\" />",
    baixar: "<path d=\"M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4\" /><polyline points=\"7 10 12 15 17 10\" /><line x1=\"12\" x2=\"12\" y1=\"15\" y2=\"3\" />",
    imprimir: "<path d=\"M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2\" /><path d=\"M6 9V3a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v6\" /><rect x=\"6\" y=\"14\" width=\"12\" height=\"8\" rx=\"1\" />",
    importar: "<path d=\"M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z\" /><path d=\"M14 2v4a2 2 0 0 0 2 2h4\" /><path d=\"M12 12v6\" /><path d=\"m15 15-3-3-3 3\" />",
    ok: "<path d=\"M20 6 9 17l-5-5\" />",
    nota2: "<path d=\"M16 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V8Z\" /><path d=\"M15 3v4a2 2 0 0 0 2 2h4\" />",
    colar: "<path d=\"M15 2H9a1 1 0 0 0-1 1v2c0 .6.4 1 1 1h6c.6 0 1-.4 1-1V3c0-.6-.4-1-1-1Z\" /><path d=\"M8 4H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2M16 4h2a2 2 0 0 1 2 2v2M11 14h10\" /><path d=\"m17 10 4 4-4 4\" />",
    alerta: "<path d=\"m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3\" /><path d=\"M12 9v4\" /><path d=\"M12 17h.01\" />",
    erro: "<circle cx=\"12\" cy=\"12\" r=\"10\" /><line x1=\"12\" x2=\"12\" y1=\"8\" y2=\"12\" /><line x1=\"12\" x2=\"12.01\" y1=\"16\" y2=\"16\" />",
    certo: "<circle cx=\"12\" cy=\"12\" r=\"10\" /><path d=\"m9 12 2 2 4-4\" />",
    compartilhar: "<circle cx=\"18\" cy=\"5\" r=\"3\" /><circle cx=\"6\" cy=\"12\" r=\"3\" /><circle cx=\"18\" cy=\"19\" r=\"3\" /><line x1=\"8.59\" x2=\"15.42\" y1=\"13.51\" y2=\"17.49\" /><line x1=\"15.41\" x2=\"8.59\" y1=\"6.51\" y2=\"10.49\" />",
    whatsapp: "<path d=\"M7.9 20A9 9 0 1 0 4 16.1L2 22Z\" />",
    lista: "<path d=\"M3 12h.01\" /><path d=\"M3 18h.01\" /><path d=\"M3 6h.01\" /><path d=\"M8 12h13\" /><path d=\"M8 18h13\" /><path d=\"M8 6h13\" />",
    grade: "<rect width=\"7\" height=\"7\" x=\"3\" y=\"3\" rx=\"1\" /><rect width=\"7\" height=\"7\" x=\"14\" y=\"3\" rx=\"1\" /><rect width=\"7\" height=\"7\" x=\"14\" y=\"14\" rx=\"1\" /><rect width=\"7\" height=\"7\" x=\"3\" y=\"14\" rx=\"1\" />",
    relogio: "<circle cx=\"12\" cy=\"12\" r=\"10\" /><polyline points=\"12 6 12 12 16 14\" />",
    offline: "<path d=\"M12 20h.01\" /><path d=\"M8.5 16.429a5 5 0 0 1 7 0\" /><path d=\"M5 12.859a10 10 0 0 1 5.17-2.69\" /><path d=\"M19 12.859a10 10 0 0 0-2.007-1.523\" /><path d=\"M2 8.82a15 15 0 0 1 4.177-2.643\" /><path d=\"M22 8.82a15 15 0 0 0-11.288-3.764\" /><path d=\"m2 2 20 20\" />",
    nuvem: "<path d=\"M17.5 19H9a7 7 0 1 1 6.71-9h1.79a4.5 4.5 0 1 1 0 9Z\" />",
    atualizar: "<path d=\"M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8\" /><path d=\"M21 3v5h-5\" /><path d=\"M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16\" /><path d=\"M8 16H3v5\" />",
    sol: "<circle cx=\"12\" cy=\"12\" r=\"4\" /><path d=\"M12 2v2\" /><path d=\"M12 20v2\" /><path d=\"m4.93 4.93 1.41 1.41\" /><path d=\"m17.66 17.66 1.41 1.41\" /><path d=\"M2 12h2\" /><path d=\"M20 12h2\" /><path d=\"m6.34 17.66-1.41 1.41\" /><path d=\"m19.07 4.93-1.41 1.41\" />",
    lua: "<path d=\"M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z\" />",
    auto: "<rect width=\"20\" height=\"14\" x=\"2\" y=\"3\" rx=\"2\" /><line x1=\"8\" x2=\"16\" y1=\"21\" y2=\"21\" /><line x1=\"12\" x2=\"12\" y1=\"17\" y2=\"21\" />",
    instalar: "<rect width=\"14\" height=\"20\" x=\"5\" y=\"2\" rx=\"2\" ry=\"2\" /><path d=\"M12 18h.01\" />",
    igreja: "<path d=\"M10 9h4\" /><path d=\"M12 7v5\" /><path d=\"M14 22v-4a2 2 0 0 0-4 0v4\" /><path d=\"M18 22V5.618a1 1 0 0 0-.553-.894l-4.553-2.277a2 2 0 0 0-1.788 0L6.553 4.724A1 1 0 0 0 6 5.618V22\" /><path d=\"m18 7 3.447 1.724a1 1 0 0 1 .553.894V20a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V9.618a1 1 0 0 1 .553-.894L6 7\" />",
    editar: "<path d=\"M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z\" /><path d=\"m15 5 4 4\" />",
    seta: "<path d=\"M5 12h14\" /><path d=\"m12 5 7 7-7 7\" />",
    info: "<circle cx=\"12\" cy=\"12\" r=\"10\" /><path d=\"M12 16v-4\" /><path d=\"M12 8h.01\" />",
    link: "<path d=\"M15 3h6v6\" /><path d=\"M10 14 21 3\" /><path d=\"M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6\" />",
    filtro: "<line x1=\"21\" x2=\"14\" y1=\"4\" y2=\"4\" /><line x1=\"10\" x2=\"3\" y1=\"4\" y2=\"4\" /><line x1=\"21\" x2=\"12\" y1=\"12\" y2=\"12\" /><line x1=\"8\" x2=\"3\" y1=\"12\" y2=\"12\" /><line x1=\"21\" x2=\"16\" y1=\"20\" y2=\"20\" /><line x1=\"12\" x2=\"3\" y1=\"20\" y2=\"20\" /><line x1=\"14\" x2=\"14\" y1=\"2\" y2=\"6\" /><line x1=\"8\" x2=\"8\" y1=\"10\" y2=\"14\" /><line x1=\"16\" x2=\"16\" y1=\"18\" y2=\"22\" />",
    livro: "<path d=\"M12 7v14\" /><path d=\"M3 18a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h5a4 4 0 0 1 4 4 4 4 0 0 1 4-4h5a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1h-6a3 3 0 0 0-3 3 3 3 0 0 0-3-3z\" />",
    pessoa: "<circle cx=\"12\" cy=\"8\" r=\"5\" /><path d=\"M20 21a8 8 0 0 0-16 0\" />",
    pessoaMais: "<path d=\"M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2\" /><circle cx=\"9\" cy=\"7\" r=\"4\" /><line x1=\"19\" x2=\"19\" y1=\"8\" y2=\"14\" /><line x1=\"22\" x2=\"16\" y1=\"11\" y2=\"11\" />",
    calendarioMais: "<path d=\"M8 2v4\" /><path d=\"M16 2v4\" /><path d=\"M21 13V6a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h8\" /><path d=\"M3 10h18\" /><path d=\"M16 19h6\" /><path d=\"M19 16v6\" />",
    sino: "<path d=\"M10.268 21a2 2 0 0 0 3.464 0\" /><path d=\"M3.262 15.326A1 1 0 0 0 4 17h16a1 1 0 0 0 .74-1.673C19.41 13.956 18 12.499 18 8A6 6 0 0 0 6 8c0 4.499-1.411 5.956-2.738 7.326\" />",
    lixeira: "<path d=\"M3 6h18\" /><path d=\"M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6\" /><path d=\"M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2\" /><line x1=\"10\" x2=\"10\" y1=\"11\" y2=\"17\" /><line x1=\"14\" x2=\"14\" y1=\"11\" y2=\"17\" />",
    calendario: "<path d=\"M8 2v4\" /><path d=\"M16 2v4\" /><rect width=\"18\" height=\"18\" x=\"3\" y=\"4\" rx=\"2\" /><path d=\"M3 10h18\" /><path d=\"M8 14h.01\" /><path d=\"M12 14h.01\" /><path d=\"M16 14h.01\" /><path d=\"M8 18h.01\" /><path d=\"M12 18h.01\" /><path d=\"M16 18h.01\" />",
    nota: "<path d=\"M9 18V5l12-2v13\" /><circle cx=\"6\" cy=\"18\" r=\"3\" /><circle cx=\"18\" cy=\"16\" r=\"3\" />",
    microfone: "<path d=\"M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z\" /><path d=\"M19 10v2a7 7 0 0 1-14 0v-2\" /><line x1=\"12\" x2=\"12\" y1=\"19\" y2=\"22\" />",
    corda: "<path d=\"m11.9 12.1 4.514-4.514\" /><path d=\"M20.1 2.3a1 1 0 0 0-1.4 0l-1.114 1.114A2 2 0 0 0 17 4.828v1.344a2 2 0 0 1-.586 1.414A2 2 0 0 1 17.828 7h1.344a2 2 0 0 0 1.414-.586L21.7 5.3a1 1 0 0 0 0-1.4z\" /><path d=\"m6 16 2 2\" /><path d=\"M8.2 9.9C8.7 8.8 9.8 8 11 8c2.8 0 5 2.2 5 5 0 1.2-.8 2.3-1.9 2.8l-.9.4A2 2 0 0 0 12 18a4 4 0 0 1-4 4c-3.3 0-6-2.7-6-6a4 4 0 0 1 4-4 2 2 0 0 0 1.8-1.2z\" /><circle cx=\"11.5\" cy=\"12.5\" r=\".5\" fill=\"currentColor\" />",
    teclado: "<rect width=\"20\" height=\"16\" x=\"2\" y=\"4\" rx=\"2\" /><path d=\"M6 8h4\" /><path d=\"M14 8h.01\" /><path d=\"M18 8h.01\" /><path d=\"M2 12h20\" /><path d=\"M6 12v4\" /><path d=\"M10 12v4\" /><path d=\"M14 12v4\" /><path d=\"M18 12v4\" />",
    bateria: "<path d=\"m2 2 8 8\" /><path d=\"m22 2-8 8\" /><ellipse cx=\"12\" cy=\"9\" rx=\"10\" ry=\"5\" /><path d=\"M7 13.4v7.9\" /><path d=\"M12 14v8\" /><path d=\"M17 13.4v7.9\" /><path d=\"M2 9v8a10 5 0 0 0 20 0V9\" />",
  };
  function icone(nome) {
    const s = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    s.setAttribute("viewBox", "0 0 24 24");
    s.setAttribute("class", "i");
    s.setAttribute("aria-hidden", "true");
    s.innerHTML = ICONES[nome] || "";
    return s;
  }

  const porId = E.porId;
  const clone = (x) => JSON.parse(JSON.stringify(x));
  const hoje = () => E.isoData(new Date());
  const servidor = window.EscalaServidor || null;
  const celular = () => matchMedia(MOBILE).matches;
  const nomeTela = (id) => (TELAS.find((t) => t.id === id) || { nome: "Sua disponibilidade" }).nome;

  function iniciais(nome) {
    const partes = String(nome || "?").trim().split(/\s+/).filter(Boolean);
    return ((partes[0] || "?")[0] + (partes.length > 1 ? partes[partes.length - 1][0] : "")).toUpperCase();
  }
  /** Avatar com iniciais; a cor sai do id, sempre a mesma para a mesma pessoa. */
  function avatar(p, extra) {
    const id = String((p && p.id) || "");
    let n = 0;
    for (const c of id) n = (n * 31 + c.charCodeAt(0)) % 997;
    return h("span", { class: `avatar${extra ? ` ${extra}` : ""}`, "data-cor": String((n % 6) + 1), "aria-hidden": "true" }, iniciais(p && p.nome));
  }

  /* ---------------------------------------------- ícone de cada função */

  // Microfone para quem canta, instrumento de corda para violão, guitarra e contrabaixo, teclas para
  // teclado e tambor para bateria. Funções novas caem no ícone que o nome sugere (ou numa nota).
  const FUNCOES_VISUAIS = [
    { padrao: /voc|voz|cant|coral|back/, icone: "microfone", cor: "voz" },
    { padrao: /violao|viola/, icone: "corda", cor: "violao" },
    { padrao: /guitarra/, icone: "corda", cor: "guitarra" },
    { padrao: /baixo/, icone: "corda", cor: "baixo" },
    { padrao: /teclad|piano|orgao|sintet/, icone: "teclado", cor: "teclado" },
    { padrao: /bateria|percuss|cajon|pandeiro/, icone: "bateria", cor: "bateria" },
  ];
  function visualDaFuncao(funcaoId) {
    const f = porId(state.funcoes, funcaoId) || { id: funcaoId, nome: funcaoId };
    const texto = E.normalizar(`${f.id} ${f.nome}`);
    return FUNCOES_VISUAIS.find((v) => v.padrao.test(texto)) || { icone: "musica", cor: "outra" };
  }
  /** Selo colorido com o ícone da função (ex.: microfone para vocal). */
  function seloFuncao(funcaoId, extra) {
    const v = visualDaFuncao(funcaoId);
    return h("span", { class: `instr${extra ? ` ${extra}` : ""}`, "data-funcao": v.cor, "aria-hidden": "true", title: E.nomeFuncao(state, funcaoId) }, icone(v.icone));
  }
  /** Avatar com o selo da função principal da pessoa no canto. */
  function avatarComFuncao(p, extra) {
    const principal = (p.funcoes || [])[0] || (p.apoio || [])[0];
    return h("span", { class: "avatar-funcao" }, avatar(p, extra), principal ? seloFuncao(principal, "canto") : null);
  }

  /* --------------------------------------------------------- tema */

  const CHAVE_TEMA = "escala-louvor:tema";
  function temaSalvo() {
    try { return localStorage.getItem(CHAVE_TEMA) || "auto"; } catch (e) { return "auto"; }
  }
  function aplicarTema(tema) {
    if (tema === "light" || tema === "dark") document.documentElement.dataset.theme = tema;
    else delete document.documentElement.dataset.theme;
    const escuro = tema === "dark" || (tema !== "light" && matchMedia("(prefers-color-scheme: dark)").matches);
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.content = escuro ? "#0a1626" : "#0B2345";
  }
  aplicarTema(temaSalvo());

  function proximoDomingo() {
    const d = new Date();
    d.setDate(d.getDate() + ((7 - d.getDay()) % 7 || 7));
    return E.isoData(d);
  }
  function proximoMes() {
    const d = new Date();
    d.setDate(1);
    d.setMonth(d.getMonth() + 1);
    return E.isoData(d).slice(0, 7);
  }

  /** Aviso no rodapé, com ação opcional (ex.: Desfazer). */
  function avisar(msg, acao) {
    // Sem conexão, a alteração foi recusada: não mostra o "salvo" que a tela pediria logo depois.
    if (ui.somenteLeitura && !(acao && acao.semConexao) && Date.now() - (ui.bloqueouEm || 0) < 100) return;
    const area = document.getElementById("avisos-rodape");
    const el = h("div", { class: "aviso-rodape", role: "status" }, h("span", {}, msg),
      acao ? h("button", { onclick: () => { el.remove(); acao.fazer(); } }, acao.rotulo) : null);
    area.replaceChildren(el);
    setTimeout(() => el.remove(), acao ? 7000 : 3200);
  }

  /** Faz uma alteração que pode ser desfeita pelo aviso do rodapé. */
  /** Aviso das vagas que o sorteio deixou vazias por falta de quem marcou "posso". */
  function avisoVazias(esc) {
    if (!E.soQuemPode(state)) return "";
    const n = esc.cultos.filter((c) => !E.liderDe(esc, c)).reduce((t, c) => t + c.equipe.filter((v) => !v.pessoaId).length, 0);
    return n ? ` ${n} ${n === 1 ? "vaga ficou vazia" : "vagas ficaram vazias"}: só entra quem marcou "posso" no dia.` : "";
  }

  /** Depois de gerar: o que saiu, o que ficou vazio e o que fazer agora (conferir, publicar ou desfazer). */
  function resumoGerada(esc) {
    const principais = esc.cultos.filter((c) => !E.liderDe(esc, c));
    const vagas = principais.flatMap((c) => c.equipe);
    const cheias = vagas.filter((v) => v.pessoaId).length;
    const musicas = esc.cultos.filter((c) => !E.liderMusical(esc, c)).flatMap((c) => c.musicas);
    const comMusica = musicas.filter((m) => m.id).length;
    const vezes = {};
    for (const v of vagas) if (v.pessoaId) vezes[v.pessoaId] = (vezes[v.pessoaId] || 0) + 1;
    const n = Object.values(vezes);
    const item = (ic, titulo, sub) => h("li", {}, h("div", { class: "linha" }, h("span", { class: "icone-linha", "aria-hidden": "true" }, icone(ic)),
      h("span", { class: "encolhe pilha" }, h("span", { class: "titulo" }, titulo), h("span", { class: "sub" }, sub))));
    painel({
      titulo: "Escala gerada",
      sub: `${E.formatarPeriodo(esc.inicio, esc.fim)} · ${esc.cultos.length} cultos. Confira antes de publicar: a equipe só vê depois de publicada.`,
      corpo: [
        h("ul", { class: "lista cartao" },
          item("pessoas", `${cheias} de ${vagas.length} vagas preenchidas`, E.soQuemPode(state) ? "Só entrou quem marcou \"posso\" no dia. Ninguém foi escalado em dia que marcou \"não posso\"." : "Distribuídas entre quem faz cada função."),
          n.length ? item("certo", `${Object.keys(vezes).length} pessoas na escala`, Math.min(...n) === Math.max(...n) ? `Cada uma serve ${n[0]} ${n[0] === 1 ? "vez" : "vezes"}.` : `Cada pessoa serve de ${Math.min(...n)} a ${Math.max(...n)} vezes.`) : null,
          item("musica", `${comMusica} de ${musicas.length} músicas escolhidas`, "Seguindo a liturgia e o tempo sem tocar cada música.")),
        vagas.length > cheias ? h("p", { class: "faixa alerta" }, icone("alerta"), `${vagas.length - cheias} ${vagas.length - cheias === 1 ? "vaga ficou" : "vagas ficaram"} sem ninguém: ninguém dessa função marcou "posso". Toque na vaga, na escala, para escolher alguém e confirmar pelo WhatsApp.`) : null,
      ],
      rodape: (fechar) => [
        h("button", { class: "btn", onclick: () => { fechar(); comDesfazer("Escala desfeita.", () => { state.escalas = state.escalas.filter((e) => e.id !== esc.id); garantirEscalaAtual(); }); } }, icone("esq"), "Desfazer"),
        h("button", { class: "btn tonal", onclick: () => fechar() }, "Conferir"),
        h("button", { class: "btn primario", onclick: () => { fechar(); publicarEscala(esc); } }, icone("enviar"), "Publicar")],
      foco: "footer .btn.tonal",
    });
  }

  function comDesfazer(msg, fn) {
    if (ui.somenteLeitura) return avisarSemConexao();
    const antes = JSON.stringify(state);
    mudou(fn);
    avisar(msg, { rotulo: "Desfazer", fazer: () => { state = JSON.parse(antes); garantirEscalaAtual(); mudou(); } });
  }

  /**
   * Erro num campo de formulário: marca o campo (aria-invalid), mostra a mensagem logo abaixo, ligada a ele
   * (aria-describedby), e põe o foco nele. Some quando a pessoa corrige.
   */
  function erroNoCampo(alvo, msg) {
    const campo = typeof alvo === "string" ? document.querySelector(alvo) : alvo;
    if (!campo) return avisar(msg);
    const id = `${campo.id || "campo"}-erro`;
    let el = document.getElementById(id);
    if (!el) {
      el = h("span", { class: "erro-campo", id, role: "alert" });
      campo.insertAdjacentElement("afterend", el);
    }
    el.replaceChildren(icone("alerta"), msg);
    const descritos = (campo.getAttribute("aria-describedby") || "").split(" ").filter(Boolean);
    campo.setAttribute("aria-invalid", "true");
    campo.setAttribute("aria-describedby", [...new Set([...descritos, id])].join(" "));
    campo.focus();
    const limpar = () => {
      campo.removeAttribute("aria-invalid");
      if (descritos.length) campo.setAttribute("aria-describedby", descritos.join(" "));
      else campo.removeAttribute("aria-describedby");
      el.remove();
      campo.removeEventListener("input", limpar);
      campo.removeEventListener("change", limpar);
    };
    campo.addEventListener("input", limpar);
    campo.addEventListener("change", limpar);
  }

  async function copiar(texto, alvo) {
    try {
      await navigator.clipboard.writeText(texto);
      avisar("Copiado. É só colar no WhatsApp.");
    } catch (e) {
      if (alvo) {
        const r = document.createRange();
        r.selectNodeContents(alvo);
        getSelection().removeAllRanges();
        getSelection().addRange(r);
      }
      avisar("Não deu para copiar sozinho. O texto ficou selecionado: use Copiar do aparelho.");
    }
  }

  /* --------------------------------------------------- armazenamento */

  const CHAVE_LOCAL = "escala-louvor:v1";
  const SECOES = ["config", "pessoas", "musicas", "cultos"];
  const ANTIGAS = ["liturgias", "oficiais"]; // de versões anteriores; apagadas depois de migrar
  const armazem = { db: null, user: null, ultimo: {}, antigas: new Set(), timer: null, salvando: false, pendente: false, sujo: false };

  function secao(nome) {
    if (nome === "config") return { versao: state.versao, igreja: state.igreja, funcoes: state.funcoes, tags: state.tags, regras: state.regras, pedido: state.pedido || null };
    return { itens: state[nome] };
  }

  function lerLocal() {
    try {
      const bruto = localStorage.getItem(CHAVE_LOCAL);
      return bruto ? JSON.parse(bruto) : null;
    } catch (e) {
      return null;
    }
  }

  function gravarLocal() {
    try {
      localStorage.setItem(CHAVE_LOCAL, JSON.stringify(state));
    } catch (e) {
      /* navegador sem armazenamento: segue na memória (ou no servidor) */
    }
  }

  async function lerNuvem(db) {
    const s = {};
    const nomes = SECOES.concat(ANTIGAS);
    const docs = await Promise.all(nomes.map((n) => db.doc(`dados/${n}`).get()));
    let achou = false;
    docs.forEach((snap, i) => {
      if (!snap.exists) return;
      achou = true;
      const nome = nomes[i];
      const dados = clone(snap.data());
      if (ANTIGAS.includes(nome)) armazem.antigas.add(nome);
      else armazem.ultimo[nome] = JSON.stringify(snap.data());
      if (nome === "config") Object.assign(s, dados);
      else s[nome] = dados.itens || [];
    });
    const escalas = await db.collection("escalas").get();
    s.escalas = escalas.docs.map((d) => {
      armazem.ultimo[`escala:${d.id}`] = JSON.stringify(d.data());
      return clone(d.data());
    });
    if (escalas.size) achou = true;
    const respostas = await db.collection("respostas").get();
    s.respostas = respostas.docs.map((d) => {
      armazem.ultimo[`resp:${d.id}`] = JSON.stringify(d.data());
      return clone(d.data());
    });
    return achou ? s : null;
  }

  /** Respostas chegam ao vivo: quem responde pelo link aparece na Agenda sem recarregar. */
  function acompanharRespostas() {
    armazem.db.collection("respostas").onSnapshot((snap) => {
      const vindas = snap.docs.map((d) => clone(d.data()));
      for (const d of snap.docs) armazem.ultimo[`resp:${d.id}`] = JSON.stringify(d.data());
      for (const chave of Object.keys(armazem.ultimo)) if (chave.startsWith("resp:") && !snap.docs.some((d) => `resp:${d.id}` === chave)) delete armazem.ultimo[chave];
      if (JSON.stringify(vindas) === JSON.stringify(state.respostas)) return;
      state.respostas = vindas;
      // Quem respondeu por um aparelho com o app antigo: a escala se ajusta aqui.
      const ajuste = !ui.somenteLeitura && ui.coordena ? ajustarEscalas() : "";
      if (ajuste) { mudou(null, false); avisar(ajuste); } else gravarLocal();
      if (!fecharAtual && ["agenda", "escala", "inicio"].includes(ui.tela)) render();
    }, () => { /* sem atualização ao vivo: as respostas aparecem ao recarregar */ });
  }

  /**
   * Escalas alteradas em outro aparelho (por exemplo, ajustadas com uma resposta nova) chegam aqui sem
   * recarregar. Uma escala com alteração deste aparelho ainda não enviada não é trocada.
   */
  function acompanharEscalas() {
    armazem.db.collection("escalas").onSnapshot((snap) => {
      let trocou = false;
      const ids = new Set();
      for (const d of snap.docs) {
        ids.add(d.id);
        const json = JSON.stringify(d.data());
        const chave = `escala:${d.id}`;
        if (armazem.ultimo[chave] === json) continue;
        const i = state.escalas.findIndex((e) => e.id === d.id);
        const intacta = i < 0 ? !(chave in armazem.ultimo) : JSON.stringify(state.escalas[i]) === armazem.ultimo[chave];
        if (!intacta) continue;
        if (i < 0) state.escalas.push(clone(d.data()));
        else state.escalas[i] = clone(d.data());
        armazem.ultimo[chave] = json;
        trocou = true;
      }
      for (const chave of Object.keys(armazem.ultimo)) {
        if (!chave.startsWith("escala:") || ids.has(chave.slice(7))) continue;
        const i = state.escalas.findIndex((e) => e.id === chave.slice(7));
        if (i >= 0 && JSON.stringify(state.escalas[i]) !== armazem.ultimo[chave]) continue;
        if (i >= 0) state.escalas.splice(i, 1);
        delete armazem.ultimo[chave];
        trocou = true;
      }
      if (!trocou) return;
      garantirEscalaAtual();
      gravarLocal();
      if (!fecharAtual) render();
    }, () => { /* sem atualização ao vivo: as escalas aparecem ao recarregar */ });
  }

  /** Indicador de salvamento: salvando, salvo, sem conexão ou falha. "Salvo" só depois da confirmação do servidor. */
  function mostrarSalvo(estado, texto) {
    const el = document.getElementById("salvo");
    el.dataset.estado = estado;
    el.lastChild.textContent = texto;
    el.title = { ok: "Tudo salvo", salvando: "Enviando as alterações", offline: "Sem conexão: as alterações ficam guardadas neste aparelho e vão quando a internet voltar", erro: "O servidor não confirmou a gravação" }[estado] || "";
  }

  function avisarSemConexao() {
    ui.bloqueouEm = Date.now();
    avisar("Sem conexão com o servidor: não dá para alterar agora.", { rotulo: "Tentar de novo", fazer: () => location.reload(), semConexao: true });
  }

  function salvar() {
    gravarLocal();
    if (!armazem.db) return mostrarSalvo("ok", "Salvo neste aparelho");
    armazem.sujo = true;
    if (!navigator.onLine) return mostrarSalvo("offline", "Sem conexão");
    mostrarSalvo("salvando", "Salvando…");
    clearTimeout(armazem.timer);
    armazem.timer = setTimeout(salvarNuvem, 600);
  }

  async function salvarNuvem() {
    if (armazem.salvando) {
      armazem.pendente = true;
      return;
    }
    armazem.salvando = true;
    try {
      for (const nome of SECOES) {
        const json = JSON.stringify(secao(nome));
        if (armazem.ultimo[nome] === json) continue;
        await armazem.db.doc(`dados/${nome}`).set(JSON.parse(json));
        armazem.ultimo[nome] = json;
      }
      const vivas = new Set();
      for (const esc of state.escalas) {
        vivas.add(esc.id);
        const json = JSON.stringify(esc);
        if (armazem.ultimo[`escala:${esc.id}`] === json) continue;
        await armazem.db.collection("escalas").doc(esc.id).set(JSON.parse(json));
        armazem.ultimo[`escala:${esc.id}`] = json;
      }
      for (const chave of Object.keys(armazem.ultimo)) {
        if (!chave.startsWith("escala:") || vivas.has(chave.slice(7))) continue;
        await armazem.db.collection("escalas").doc(chave.slice(7)).delete();
        delete armazem.ultimo[chave];
      }
      const respostasVivas = new Set();
      for (const r of state.respostas || []) {
        respostasVivas.add(r.id);
        const json = JSON.stringify(r);
        if (armazem.ultimo[`resp:${r.id}`] === json) continue;
        await armazem.db.collection("respostas").doc(r.id).set(JSON.parse(json));
        armazem.ultimo[`resp:${r.id}`] = json;
      }
      for (const chave of Object.keys(armazem.ultimo)) {
        if (!chave.startsWith("resp:") || respostasVivas.has(chave.slice(5))) continue;
        await armazem.db.collection("respostas").doc(chave.slice(5)).delete();
        delete armazem.ultimo[chave];
      }
      for (const nome of [...armazem.antigas]) {
        await armazem.db.doc(`dados/${nome}`).delete();
        armazem.antigas.delete(nome);
      }
      armazem.sujo = armazem.pendente;
      mostrarSalvo("ok", "Salvo");
    } catch (e) {
      armazem.sujo = true;
      const semRede = !navigator.onLine || e instanceof TypeError;
      if (semRede) {
        mostrarSalvo("offline", "Sem conexão");
        return;
      }
      const msg = {
        quota_exceeded: "O espaço de dados acabou. Exclua escalas antigas.",
        invalid_argument: "Uma parte dos dados ficou grande demais para salvar.",
        origem: "O servidor recusou a gravação. Recarregue a página e tente de novo.",
      }[e && e.code] || "Não consegui salvar no servidor agora. Tento de novo na próxima alteração.";
      mostrarSalvo("erro", "Falha ao salvar");
      avisar(msg);
    } finally {
      armazem.salvando = false;
      if (armazem.pendente) {
        armazem.pendente = false;
        salvarNuvem();
      }
    }
  }

  /** Aplica uma alteração, mantém os cultos ligados em dia, salva e redesenha. */
  function mudou(fn, redesenhar) {
    if (ui.somenteLeitura && fn) return avisarSemConexao();
    if (fn) fn();
    for (const e of state.escalas) E.sincronizarEscala(e);
    salvar();
    if (redesenhar !== false) render();
  }

  async function iniciar() {
    const salvoLocal = lerLocal();
    if (servidor) {
      armazem.db = servidor.db;
      armazem.user = servidor.user;
    }
    let remoto = null;
    if (armazem.db) {
      try {
        remoto = await lerNuvem(armazem.db);
      } catch (e) {
        // Sem o servidor, mostra a última cópia deste aparelho, mas não deixa editar:
        // assim nada salvo aqui some quando o servidor voltar.
        armazem.db = null;
        ui.somenteLeitura = !!salvoLocal;
        if (!salvoLocal) avisar("Não consegui abrir os dados do servidor.");
      }
    }
    const base = D.configuracaoBase();
    const versaoAntes = Number(((remoto || salvoLocal) || {}).versao) || 0;
    if (remoto) state = E.migrar(remoto, base, D.repertorio());
    else if (salvoLocal) state = E.migrar(salvoLocal, base, D.repertorio());
    else state = estadoInicial();
    // Sem permissão de editar, a pessoa só vê a tela de disponibilidade (no site, todos editam).
    if (armazem.db && armazem.user) {
      try { ui.coordena = await armazem.user.canEdit(); } catch (e) { ui.coordena = false; }
    }
    const { tela: hash, dias } = lerHash();
    if (TELAS.some((t) => t.id === hash)) ui.tela = hash;
    if (dias) ui.louvoresDias = dias;
    if (hash === "disponibilidade") ui.tela = "disponibilidade";
    else if (!ui.coordena && !["louvores", "musicas", "servir", "mais"].includes(hash)) ui.tela = "meu";
    garantirEscalaAtual();
    // Respostas que chegaram enquanto o app estava fechado entram na escala agora.
    const ajusteInicial = !ui.somenteLeitura && ui.coordena ? ajustarEscalas() : "";
    // Versão 6: as escalas em aberto passam uma vez para a ordem da liturgia (trinitário, ofertório, louvores).
    if (versaoAntes && versaoAntes < 6 && !ui.somenteLeitura && ui.coordena) {
      for (const esc of E.escalasAtivas(state, hoje())) E.aplicarLiturgia(state, esc, hoje(), E.criarAleatorio((Number(esc.seed) || 1) + 6));
    }
    if (ui.somenteLeitura) mostrarSalvo("offline", "Sem conexão");
    else if (ui.coordena) salvar(); // grava a migração (ou os dados iniciais) e leva para o servidor o que estava só no aparelho
    else mostrarSalvo("ok", armazem.db ? "Conectado" : "Neste aparelho");
    if (armazem.db) { acompanharRespostas(); acompanharEscalas(); }
    vigiarConexao();
    render();
    if (ajusteInicial && ui.tela !== "disponibilidade" && ui.tela !== "louvores") avisar(ajusteInicial);
    registrarApp();
  }

  /** Sem internet: avisa no indicador; quando volta, envia o que ficou pendente. */
  function vigiarConexao() {
    const topo = document.getElementById("topo");
    addEventListener("scroll", () => topo.classList.toggle("rolou", window.scrollY > 4), { passive: true });
    // Links internos (#escala, logo → #inicio) e voltar do navegador trocam de tela.
    addEventListener("hashchange", () => {
      const { tela: alvo, dias } = lerHash();
      const mudouDias = alvo === "louvores" && dias && dias !== ui.louvoresDias;
      if ((alvo !== ui.tela || mudouDias) && TELAS.some((t) => t.id === alvo)) {
        if (fecharAtual) fecharAtual(true);
        ui.tela = alvo;
        if (dias) ui.louvoresDias = dias;
        render();
      }
    });
    addEventListener("offline", () => { if (armazem.db) mostrarSalvo("offline", "Sem conexão"); });
    addEventListener("online", () => {
      if (ui.somenteLeitura) return avisar("A conexão voltou.", { rotulo: "Recarregar", fazer: () => location.reload() });
      if (armazem.db && armazem.sujo) { mostrarSalvo("salvando", "Salvando…"); salvarNuvem(); }
      else if (armazem.db) mostrarSalvo("ok", "Salvo");
    });
    addEventListener("beforeunload", (e) => {
      if (armazem.db && armazem.sujo) { e.preventDefault(); e.returnValue = ""; }
    });
  }

  /** PWA: service worker (só no site) e convite de instalação. */
  function registrarApp() {
    addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); ui.instalar = e; if (ui.tela === "ajustes") render(); });
    if (!servidor || !("serviceWorker" in navigator) || !/^https?:$/.test(location.protocol)) return;
    let pediuAtualizar = false;
    navigator.serviceWorker.register("sw.js").then((reg) => {
      const oferecer = (sw) => avisar("Há uma versão nova do app.", { rotulo: "Atualizar", fazer: () => { pediuAtualizar = true; sw.postMessage("ativar"); } });
      if (reg.waiting && navigator.serviceWorker.controller) oferecer(reg.waiting);
      reg.addEventListener("updatefound", () => {
        const novo = reg.installing;
        if (!novo) return;
        novo.addEventListener("statechange", () => { if (novo.state === "installed" && navigator.serviceWorker.controller) oferecer(novo); });
      });
    }).catch(() => { /* sem service worker: o app funciona igual, só não instala */ });
    // Só recarrega quando a pessoa pediu a versão nova (na primeira visita o service worker assume sem recarregar).
    navigator.serviceWorker.addEventListener("controllerchange", () => { if (pediuAtualizar) { pediuAtualizar = false; location.reload(); } });
  }

  function estadoInicial() {
    const s = D.estadoInicial();
    const inicio = proximoDomingo();
    s.escalas.push(E.gerarEscala(s, { inicio, fim: E.somarDias(inicio, 13), tipo: "quinzenal", seed: 1 }));
    return s;
  }

  const CHAVE_ABERTA = "escala-louvor:aberta";

  /** Lembra, só neste aparelho, qual escala estava aberta. */
  function lembrarAberta() {
    try { localStorage.setItem(CHAVE_ABERTA, ui.escalaId || ""); } catch (e) { /* sem armazenamento */ }
  }

  function garantirEscalaAtual() {
    if (!ui.escalaId) {
      try { ui.escalaId = localStorage.getItem(CHAVE_ABERTA) || null; } catch (e) { /* sem armazenamento */ }
    }
    // Mostra a escala em vigor (ou a próxima). As cumpridas ficam no arquivo e só abrem quando alguém escolhe.
    const ativas = E.escalasAtivas(state, hoje());
    const lembrada = porId(state.escalas, ui.escalaId);
    if (lembrada && (!E.escalaCumprida(lembrada, hoje()) || !ativas.length)) return;
    ui.escalaId = ativas.length ? ativas[0].id : null;
  }

  /** Escala do início: a aberta, se ainda não terminou; senão a que está em vigor (ou a próxima). */
  function escalaDoInicio() {
    const aberta = porId(state.escalas, ui.escalaId);
    if (aberta && !E.escalaCumprida(aberta, hoje())) return aberta;
    return E.escalasAtivas(state, hoje())[0] || null;
  }

  /* ---------------------------------------------------------- moldura */

  function irPara(tela) {
    ui.tela = tela;
    try { history.replaceState(null, "", tela === "louvores" ? `#louvores?dias=${ui.louvoresDias}` : `#${tela}`); } catch (e) { /* sem histórico */ }
    render();
  }

  /** O app no jeito do integrante: quem não tem PIN, ou a liderança vendo como a equipe vê. */
  const modoIntegrante = () => !ui.coordena || !!ui.comoIntegrante;

  function render() {
    const integ = modoIntegrante();
    if (integ && ["inicio", "escala", "agenda", "equipe", "ajustes", "historico"].includes(ui.tela)) ui.tela = ui.tela === "escala" ? "servir" : ui.tela === "ajustes" ? "mais" : "meu";
    if (!integ && ["meu", "servir"].includes(ui.tela)) ui.tela = "inicio";
    const semNav = ui.tela === "louvores" || (!integ && ui.tela === "disponibilidade");
    document.body.classList.toggle("sem-nav", semNav);
    document.body.classList.toggle("so-lista", ui.tela === "louvores");
    const inferior = document.getElementById("nav-inferior");
    inferior.hidden = semNav;
    const atual = (id) => (ui.tela === id ? "page" : null);
    const tela = (id) => TELAS.find((t) => t.id === id);
    const navLateral = integ ? NAV_INTEGRANTE.map(([id, nome, ic]) => ({ id, nome, icone: ic })) : NAV_LATERAL.map(tela);
    const navCelular = integ ? NAV_INTEGRANTE.map(([id, nome, ic]) => ({ id, nome, icone: ic })) : NAV_CELULAR.map(tela);
    document.getElementById("nav-lateral").replaceChildren(...navLateral.map((t) => h("button", { "aria-current": atual(t.id), onclick: () => irPara(t.id) }, icone(t.icone), t.nome)));
    inferior.replaceChildren(...navCelular.map((t) => h("button", { "aria-current": atual(t.id), onclick: () => irPara(t.id) }, h("span", { class: "pilula" }, icone(t.icone)), t.nome)));
    const igreja = (state.igreja && state.igreja.nome) || "";
    document.getElementById("nome-igreja").textContent = igreja;
    document.getElementById("nome-igreja-lateral").textContent = igreja;
    document.getElementById("hoje-lateral").textContent = E.formatarData(hoje(), "longa");
    document.getElementById("topo-titulo").replaceChildren(h("b", {}, nomeTela(ui.tela)), igreja ? ` · ${igreja}` : "");
    document.title = `${nomeTela(ui.tela)} · Escala do Louvor`;
    const telas = { meu: telaMeu, servir: telaServir, mais: telaMais, historico: telaHistorico, inicio: telaInicio, escala: telaEscala, agenda: telaAgenda, disponibilidade: telaDisponibilidade, musicas: telaMusicas, equipe: telaEquipe, ajustes: telaAjustes, louvores: telaLouvores, guia: telaGuia };
    lembrarAberta();
    const novaTela = ui.ultimaTela !== ui.tela;
    ui.ultimaTela = ui.tela;
    const y = window.scrollY;
    const conteudo = telas[ui.tela]();
    if (novaTela) conteudo.classList.add("entra");
    if (ui.somenteLeitura && !semNav) conteudo.prepend(h("div", { class: "faixa alerta", role: "status" }, icone("offline"),
      h("span", {}, "Sem conexão com o servidor. Você está vendo a última cópia salva neste aparelho; as alterações ficam bloqueadas até a conexão voltar."),
      h("button", { class: "btn", onclick: () => location.reload() }, icone("atualizar"), "Tentar de novo")));
    document.getElementById("app").replaceChildren(conteudo);
    window.scrollTo({ top: novaTela ? 0 : y });
  }

  /* ----------------------------------------------------------- painel */

  let fecharAtual = null;

  /** Painel modal: sobe da base no celular, centralizado no computador. */
  function painel({ titulo, sub, corpo, rodape, foco }) {
    if (fecharAtual) fecharAtual(true);
    const camada = document.getElementById("camada");
    const anterior = document.activeElement;
    const fechar = (semFoco) => {
      camada.replaceChildren();
      document.removeEventListener("keydown", tecla);
      fecharAtual = null;
      if (!semFoco && anterior && anterior.isConnected) anterior.focus();
    };
    // Esc fecha; Tab e Shift+Tab ficam dentro do painel enquanto ele está aberto.
    const tecla = (e) => {
      if (e.key === "Escape") return fechar();
      if (e.key !== "Tab") return;
      const focaveis = [...caixa.querySelectorAll("button, a[href], input, select, textarea, [tabindex]:not([tabindex='-1'])")].filter((x) => !x.disabled && x.offsetParent !== null);
      if (!focaveis.length) return;
      const primeiro = focaveis[0];
      const ultimo = focaveis[focaveis.length - 1];
      if (!caixa.contains(document.activeElement)) { e.preventDefault(); primeiro.focus(); }
      else if (e.shiftKey && document.activeElement === primeiro) { e.preventDefault(); ultimo.focus(); }
      else if (!e.shiftKey && document.activeElement === ultimo) { e.preventDefault(); primeiro.focus(); }
    };
    document.addEventListener("keydown", tecla);
    const caixa = h("section", { class: "painel", role: "dialog", "aria-modal": "true", "aria-labelledby": "painel-titulo" },
      h("div", {},
        h("div", { class: "alca", "aria-hidden": "true" }),
        h("header", {},
          h("div", {}, h("h2", { id: "painel-titulo" }, titulo), sub ? h("p", {}, sub) : null),
          h("button", { class: "btn icone", "aria-label": "Fechar", onclick: () => fechar() }, icone("fechar")))),
      h("div", { class: "corpo" }, corpo),
      rodape ? h("footer", {}, rodape(fechar)) : null);
    const veu = h("div", { class: "veu", onclick: (e) => { if (e.target === veu) fechar(); } }, caixa);
    camada.replaceChildren(veu);
    fecharAtual = fechar;
    // No celular, não abre o teclado sozinho: o foco vai para um botão.
    const alvo = foco ? caixa.querySelector(foco) : null;
    const usar = alvo && !(celular() && /^(INPUT|TEXTAREA)$/.test(alvo.tagName));
    (usar ? alvo : caixa.querySelector("header .btn")).focus();
    return fechar;
  }

  /** Lista de escolha com busca. Cada opção: { id, rotulo, direita, meta, busca }. */
  /**
   * Lista de escolha com busca. `filtros` (opcional): { chave, opcoes: [{ id, nome, fn(o), ordem?(a, b) }] } vira
   * uma fileira de filtros com a contagem de cada um; o escolhido fica lembrado (por `chave`) enquanto o app está aberto.
   */
  function escolher({ titulo, sub, topo, grupos, atual, vazio, aoEscolher, buscar, filtros }) {
    const campo = h("input", { type: "search", id: "busca-opcao", placeholder: "Buscar", "aria-label": "Buscar" });
    const lista = h("div", { class: "opcoes", role: "listbox", "aria-label": titulo });
    const fileira = filtros ? h("div", { class: "rolagem-x filtros-escolha", role: "group", "aria-label": "Filtrar" }) : null;
    let fechar = null;
    const filtroAtual = () => (filtros && (filtros.opcoes.find((f) => f.id === ui.filtrosEscolha[filtros.chave]) || filtros.opcoes[0])) || null;
    const desenhar = () => {
      const q = E.normalizar(campo.value);
      const f = filtroAtual();
      if (fileira) {
        const todos = grupos.flatMap((g) => g.itens);
        fileira.replaceChildren(...filtros.opcoes.map((x) => h("button", { class: "chip", "aria-pressed": String(x === f), onclick: () => { ui.filtrosEscolha[filtros.chave] = x.id; desenhar(); } },
          x.nome, h("span", { class: "conta" }, String(todos.filter(x.fn).length)))));
      }
      const blocos = [];
      for (const g of grupos) {
        const itens = g.itens.filter((o) => (!q || E.normalizar(o.busca || o.rotulo).includes(q)) && (!f || f.fn(o)));
        if (f && f.ordem) itens.sort(f.ordem);
        if (!itens.length) continue;
        if (g.titulo) blocos.push(h("div", { class: "grupo" }, g.titulo));
        for (const o of itens) {
          blocos.push(h("button", { class: "opcao", role: "option", "aria-selected": String(o.id === atual), "aria-current": String(o.id === atual), onclick: () => { fechar(); aoEscolher(o.id); } },
            h("b", {}, o.rotulo), h("span", { class: "small muted" }, o.direita || ""), o.meta ? h("span", { class: "meta" }, o.meta) : null));
        }
      }
      if (vazio) blocos.push(h("button", { class: "opcao", onclick: () => { fechar(); aoEscolher(null); } }, h("b", { class: "muted" }, vazio), h("span")));
      if (!blocos.length) blocos.push(h("p", { class: "muted small", style: "padding:var(--e-3)" }, "Nada encontrado."));
      lista.replaceChildren(...blocos);
    };
    campo.addEventListener("input", desenhar);
    desenhar();
    fechar = painel({ titulo, sub, corpo: [topo, buscar ? h("div", { class: "busca" }, icone("busca"), campo) : null, fileira, lista], foco: buscar ? "#busca-opcao" : ".opcao" });
  }

  /* ---------------------------------------------------------- início */

  /** Cultos de hoje em diante, de todas as escalas, em ordem. */
  function proximosCultos() {
    const lista = [];
    for (const e of state.escalas) for (const c of e.cultos) if (c.data >= hoje()) lista.push({ escala: e, culto: c });
    return lista.sort((a, b) => `${a.culto.data}${a.culto.hora || ""}`.localeCompare(`${b.culto.data}${b.culto.hora || ""}`));
  }

  function integrantesDe(escala) {
    const ids = new Set();
    for (const c of escala.cultos) for (const v of c.equipe || []) if (v.pessoaId) ids.add(v.pessoaId);
    return [...ids].map((id) => porId(state.pessoas, id)).filter(Boolean);
  }

  /**
   * Um número só para "a resolver" (erros e avisos) em todas as telas; as vagas que esperam alguém
   * marcar "posso" contam à parte, em tom neutro.
   */
  function contarAvisos(avisos) {
    const resolver = avisos.filter((a) => a.nivel === "erro" || a.nivel === "alerta");
    return { resolver, temErro: resolver.some((a) => a.nivel === "erro"), espera: avisos.filter((a) => a.nivel === "espera") };
  }
  const ORDEM_NIVEL = { erro: 0, alerta: 1, espera: 2 };
  const porNivel = (a, b) => (ORDEM_NIVEL[a.nivel] ?? 3) - (ORDEM_NIVEL[b.nivel] ?? 3);
  const vagasTexto = (n) => `${n} ${n === 1 ? "vaga aguardando" : "vagas aguardando"} disponibilidade`;

  /** Pendências da escala; na que está em andamento, só as dos dias que ainda vão acontecer. */
  function avisosQueVem(escala) {
    const todos = E.validarEscala(state, escala);
    if (E.escalaCumprida(escala, hoje())) return todos;
    return todos.filter((a) => escala.cultos[a.ci] && escala.cultos[a.ci].data >= hoje());
  }

  function vigencia(escala) {
    if (escala.especial) return "Culto especial";
    if (escala.inicio <= hoje() && escala.fim >= hoje()) return "Em vigor";
    return escala.inicio > hoje() ? "Próxima escala" : "Cumprida";
  }

  function abrirCulto(escala, cultoId) {
    ui.escalaId = escala.id;
    irPara("escala");
    setTimeout(() => irParaCulto(cultoId), 80);
  }

  function quandoFalta(iso) {
    const dias = Math.round((E.parseData(iso) - E.parseData(hoje())) / 86400000);
    return dias === 0 ? "Hoje" : dias === 1 ? "Amanhã" : `Em ${dias} dias`;
  }

  function telaInicio() {
    const escala = escalaDoInicio();
    const igreja = (state.igreja && state.igreja.nome) || "";
    const cab = h("div", { class: "cabecalho" },
      h("div", {}, h("p", { class: "muted" }, `${E.formatarData(hoje(), "longa")}${igreja ? ` · ${igreja}` : ""}`), h("h1", {}, "Painel da liderança")),
      h("div", { class: "acoes" },
        h("button", { class: "btn", onclick: novaEscala }, icone("calendarioMais"), "Nova escala"),
        h("button", { class: "btn texto", onclick: cultoEspecialNovo }, icone("mais"), "Culto especial"),
        h("button", { class: "btn texto so-largo", onclick: () => irPara("disponibilidade") }, icone("certo"), "Minha disponibilidade"),
        h("button", { class: "btn texto so-largo", onclick: () => { ui.comoIntegrante = true; irPara("meu"); } }, icone("pessoa"), "Ver como integrante")));
    if (!escala && state.escalas.length) {
      return h("div", { class: "tela" }, cab, h("div", { class: "painel-inicio" }, cartaoDisponibilidade(), cartaoProximo(), cartaoRepertorio()));
    }
    if (!escala) {
      return h("div", { class: "tela" }, cab,
        h("div", { class: "estado-vazio" }, h("span", { class: "estado-vazio-icone" }, icone("escala")),
          h("h2", {}, "Nenhuma escala ainda"),
          h("p", {}, "Escolha o período e o app distribui a equipe e as músicas de cada culto, seguindo a orientação do pastor para os cultos solenes."),
          h("button", { class: "btn primario", onclick: novaEscala }, icone("mais"), "Criar a primeira escala")));
    }
    const avisos = avisosQueVem(escala).sort(porNivel);
    const conta = contarAvisos(avisos);
    const integrantes = integrantesDe(escala);
    // ordem do que pede ação: respostas, pendências, próximo culto; depois o resumo da escala
    const cards = [cartaoDisponibilidade(), cartaoPendencias(escala, avisos, conta), cartaoProximo(), cartaoVigente(escala, conta, integrantes), cartaoRepertorio()];
    return h("div", { class: "tela" }, cab, h("div", { class: "painel-inicio" }, cards));
  }

  function cartaoProximo() {
    const prox = proximosCultos()[0];
    if (!prox) {
      return h("section", { class: "cartao largo-2" }, h("div", { class: "cartao-cab" }, h("h2", {}, icone("relogio"), "Próximo culto")),
        h("div", { class: "secao" }, h("p", { class: "muted" }, "Nenhum culto programado nas escalas. Crie a escala do próximo período."),
          h("div", { class: "acoes" },
            h("button", { class: "btn primario", onclick: novaEscala }, icone("mais"), "Nova escala"),
            botaoArquivo())));
    }
    const { escala } = prox;
    const base = E.liderDe(escala, prox.culto) || prox.culto;
    const grupo = [base, ...escala.cultos.filter((c) => E.liderDe(escala, c) === base)];
    const d = E.parseData(base.data);
    const equipe = E.equipePorFuncao(base).map((g) => h("div", { class: "funcao" },
      h("span", {}, seloFuncao(g.funcao), E.nomeFuncao(state, g.funcao)),
      h("div", { class: "chips" }, g.vagas.map((v) => {
        const p = porId(state.pessoas, v.pessoaId);
        return h("span", { class: `pessoa leitura${p ? "" : " vazia"}` }, p ? [avatar(p), p.nome] : "a definir");
      }))));
    const musicas = base.musicas.map((v, k) => {
      const m = porId(state.musicas, v.id);
      return h("li", { class: "item" }, h("span", { class: `marcador ${v.tipo === "hino" ? "hino" : "louvor"}`, style: "min-width:40px;height:32px" }, v.tipo === "hino" ? (m && m.numero ? m.numero : "SH") : icone("musica")),
        h("span", {}, base.solene ? [h("span", { class: "momento", "data-momento": E.momentoDaMusica(base, k).id }, E.momentoDaMusica(base, k).nome), h("br")] : null,
          h("span", { class: "t" }, m ? (m.titulo || `Salmos e Hinos nº ${m.numero}`) : `${E.nomeTipo(v.tipo)} a definir`), m && m.tom ? h("span", { class: "s" }, ` · tom ${m.tom}`) : null), h("span"));
    });
    return h("section", { class: "cartao largo-2" },
      h("div", { class: "destaque-culto" },
        h("div", { class: "data-grande" },
          h("div", { class: "calendario-mini", "aria-hidden": "true" }, h("span", {}, E.MESES[d.getMonth()].slice(0, 3)), h("b", {}, String(d.getDate()))),
          h("div", { class: "encolhe" },
            h("span", { class: "rotulo" }, `Próximo culto · ${quandoFalta(base.data)}`),
            h("h2", {}, grupo.map((x) => x.nome).filter((n, i, a) => a.indexOf(n) === i).join(" · ")),
            h("p", { class: "quando" }, `${E.DIAS[d.getDay()]} · `, grupo.flatMap((x, i) => [i ? " e " : "", h("b", {}, x.hora)])))),
        base.solene ? h("div", { class: "selos" }, h("span", { class: "selo solene" }, "Culto solene")) : null,
        h("div", { class: "destaque-corpo" },
          equipe.length ? h("div", { class: "pilha pilha-2" }, h("span", { class: "rotulo" }, "Equipe"), h("div", { class: "funcoes" }, equipe)) : null,
          musicas.length ? h("div", { class: "pilha pilha-1" }, h("span", { class: "rotulo" }, "Repertório"), h("ul", { class: "lista-compacta sem-recuo" }, musicas)) : null)),
      h("div", { class: "rodape-cartao" },
        h("button", { class: "btn primario", onclick: () => abrirCulto(escala, base.id) }, "Abrir na escala", icone("seta"))));
  }

  /** "confirmada" é o valor guardado desde sempre; na tela, chama-se "Publicada". */
  const publicada = (escala) => escala.status === "confirmada";
  const seloSituacao = (escala) => h("span", { class: `selo ${publicada(escala) ? "ok" : "neutro"}` }, publicada(escala) ? "Publicada" : "Rascunho");

  /** Publica: a equipe passa a ver a escala. Avisa o que ainda falta resolver antes. */
  function publicarEscala(escala) {
    const n = contarAvisos(avisosQueVem(escala)).resolver.length;
    painel({
      titulo: "Publicar a escala?",
      sub: `${E.formatarPeriodo(escala.inicio, escala.fim)} · cada integrante passa a ver no app onde vai servir.`,
      corpo: n ? h("p", { class: "faixa alerta" }, icone("alerta"), `${n} ${n === 1 ? "ponto ainda está" : "pontos ainda estão"} a resolver. Dá para publicar assim e ajustar depois.`) : h("p", { class: "muted" }, "Nada a resolver. Depois de publicar, ainda dá para trocar pessoas e músicas."),
      rodape: (fechar) => [
        h("button", { class: "btn", onclick: () => fechar() }, "Agora não"),
        h("button", { class: "btn primario", onclick: () => {
          fechar();
          mudou(() => { escala.status = "confirmada"; escala.publicadaEm = new Date().toISOString(); });
          avisar("Escala publicada. A equipe já vê onde vai servir.", { rotulo: "Avisar no WhatsApp", fazer: () => enviarWhatsApp(escala) });
        } }, icone("enviar"), "Publicar")],
      foco: "footer .btn.primario",
    });
  }

  function cartaoVigente(escala, conta, integrantes) {
    const n = conta.resolver.length;
    return h("section", { class: "cartao" },
      h("div", { class: "cartao-cab" }, h("h2", {}, icone("escala"), vigencia(escala)),
        seloSituacao(escala)),
      h("div", { class: "secao junto" },
        h("b", { style: "font-family:var(--f-titulo);font-size:var(--t-xl);letter-spacing:-0.02em" }, E.formatarPeriodo(escala.inicio, escala.fim)),
        integrantes.length ? h("div", { class: "avatares", role: "img", "aria-label": `${integrantes.length} integrantes: ${integrantes.map((p) => p.nome).join(", ")}` }, integrantes.slice(0, 8).map((p) => avatar(p)),
          integrantes.length > 8 ? h("span", { class: "small muted", style: "margin-left:var(--e-2)" }, `+${integrantes.length - 8}`) : null) : null),
      h("div", { class: "dados", style: "border-radius:0" },
        h("div", {}, h("b", {}, String(escala.cultos.length)), h("span", {}, escala.cultos.length === 1 ? "culto" : "cultos")),
        h("div", {}, h("b", {}, String(integrantes.length)), h("span", {}, "integrantes")),
        h("div", { class: n ? (conta.temErro ? "erro" : "alerta") : "ok" }, h("b", {}, String(n)), h("span", {}, "a resolver"))),
      conta.espera.length ? h("p", { class: "linha-espera" }, icone("relogio"), vagasTexto(conta.espera.length)) : null,
      h("div", { class: "rodape-cartao" },
        publicada(escala) ? null : h("button", { class: "btn primario", onclick: () => publicarEscala(escala) }, icone("enviar"), "Publicar"),
        h("button", { class: "btn zap cresce", onclick: () => enviarWhatsApp(escala) }, icone("whatsapp"), "Enviar no WhatsApp"),
        h("button", { class: "btn", onclick: () => irPara("escala") }, "Ver escala")));
  }

  function cartaoPendencias(escala, avisos, conta) {
    const lista = conta.resolver;
    const itens = lista.slice(0, 5).map((a) => {
      const c = escala.cultos[a.ci];
      return h("li", {}, h("button", { onclick: () => abrirCulto(escala, (E.liderDe(escala, c) || c).id) },
        h("span", { class: `ponto ${a.nivel}`, "aria-hidden": "true" }),
        h("span", {}, h("span", { class: "t" }, a.msg), h("br"), h("span", { class: "s" }, `${E.formatarData(c.data, "dia")} · ${c.nome}`)),
        icone("dir")));
    });
    return h("section", { class: "cartao" },
      h("div", { class: "cartao-cab" }, h("h2", {}, icone("alerta"), "Precisa de atenção"), lista.length ? h("span", { class: `selo ${conta.temErro ? "erro" : "alerta"}` }, String(lista.length)) : null),
      lista.length
        ? [h("ul", { class: "lista-compacta recuo-topo-2" }, itens), lista.length > 5 ? h("div", { class: "rodape-cartao" }, h("button", { class: "btn texto", onclick: () => verAvisos(escala, avisos) }, `Ver todas (${lista.length})`)) : null]
        : h("div", { class: "secao" }, h("p", { class: "linha-icone texto-ok" }, icone("certo"), "Nada a resolver."), h("p", { class: "small muted" }, conta.espera.length ? "As vagas vazias só esperam a equipe marcar a disponibilidade." : "Todas as funções e músicas estão definidas e seguem as regras.")),
      conta.espera.length ? h("div", { class: "rodape-cartao" },
        h("span", { class: "linha-espera sem-recuo cresce sem-borda" }, icone("relogio"), vagasTexto(conta.espera.length)),
        h("button", { class: "btn texto", onclick: () => irPara("agenda") }, "Ver agenda")) : null);
  }

  function cartaoDisponibilidade() {
    const periodo = pedidoAtual();
    const dias = diasParaMarcar(periodo);
    const ativas = state.pessoas.filter((p) => p.ativo !== false);
    const respondeu = (p) => (state.respostas || []).some((r) => r.id === E.idResposta(p.id, periodo.inicio));
    const resp = ativas.filter(respondeu).length;
    const faltam = ativas.filter((p) => !respondeu(p)).sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
    const pct = ativas.length ? Math.round((resp / ativas.length) * 100) : 0;
    return h("section", { class: "cartao" },
      h("div", { class: "cartao-cab" }, h("h2", {}, icone("agenda"), "Disponibilidade")),
      h("div", { class: "secao" },
        h("p", { class: "small muted" }, `Pedido de ${E.formatarPeriodo(periodo.inicio, periodo.fim)}`),
        h("div", { class: "progresso", role: "progressbar", "aria-valuemin": 0, "aria-valuemax": ativas.length, "aria-valuenow": resp, "aria-label": "Respostas" },
          h("div", { class: "barra" }, h("span", { style: `width:${pct}%` })),
          h("span", { class: "small" }, h("b", {}, `${resp} de ${ativas.length}`), " responderam")),
        faltam.length ? h("p", { class: "small" }, h("span", { class: "muted" }, "Faltam: "), faltam.map((p) => p.nome.split(" ")[0]).join(", ")) : h("p", { class: "small texto-ok forte" }, "Todos responderam.")),
      h("div", { class: "rodape-cartao" },
        faltam.length ? h("button", { class: "btn primario", onclick: () => lembrarQuemFalta(periodo, faltam) }, icone("whatsapp"), "Lembrar quem falta") : null,
        h("button", { class: faltam.length ? "btn tonal so-largo" : "btn primario", onclick: () => irPara("disponibilidade") }, icone("certo"), "Marcar minha disponibilidade"),
        h("button", { class: "btn tonal", onclick: () => pedirNoWhatsApp(periodo, dias) }, icone("enviar"), "Pedir no WhatsApp"),
        h("button", { class: "btn texto so-largo", onclick: () => irPara("agenda") }, "Ver agenda")));
  }

  function cartaoRepertorio() {
    const ativas = state.musicas.filter((m) => m.ativo !== false);
    const ir = (filtro) => { ui.filtro = filtro; ui.busca = ""; irPara("musicas"); };
    const campo = h("input", { type: "search", placeholder: "Buscar música", "aria-label": "Buscar música no repertório",
      onkeydown: (e) => { if (e.key === "Enter") { ui.busca = e.target.value; ui.filtro = "todas"; irPara("musicas"); } } });
    return h("section", { class: "cartao" },
      h("div", { class: "cartao-cab" }, h("h2", {}, icone("musica"), "Repertório")),
      h("div", { class: "numeros" },
        h("button", { onclick: () => ir("hino") }, h("b", {}, String(ativas.filter((m) => m.tipo === "hino").length)), h("span", {}, "Salmos e Hinos")),
        h("button", { onclick: () => ir("louvor") }, h("b", {}, String(ativas.filter((m) => m.tipo === "louvor").length)), h("span", {}, "Louvores")),
        h("button", { onclick: () => ir("solene") }, h("b", {}, String(ativas.filter((m) => E.aptaSolene(state, m)).length)), h("span", {}, "Aptas ao solene"))),
      h("div", { style: "padding:0 var(--e-4) var(--e-4)" }, h("div", { class: "busca" }, icone("busca"), campo)));
  }

  /* ---------------------------------------------------------- escala */

  function telaEscala() {
    const escala = porId(state.escalas, ui.escalaId);
    if (!escala && state.escalas.length) {
      return h("div", { class: "tela" },
        h("div", { class: "cabecalho" }, h("div", {}, h("h1", {}, "Escala"))),
        h("div", { class: "estado-vazio" }, h("span", { class: "estado-vazio-icone" }, icone("arquivo")),
          h("h2", {}, "Nenhuma escala em andamento"),
          h("p", {}, "As escalas já cumpridas ficam guardadas no arquivo. Crie a escala do próximo período."),
          h("div", { class: "acoes centro" },
            h("button", { class: "btn primario", onclick: novaEscala }, icone("mais"), "Nova escala"),
            botaoArquivo())));
    }
    if (!escala) {
      return h("div", { class: "tela" },
        h("div", { class: "cabecalho" }, h("div", {}, h("h1", {}, "Escala"))),
        h("div", { class: "estado-vazio" }, h("span", { class: "estado-vazio-icone" }, icone("escala")),
          h("h2", {}, "Nenhuma escala ainda"),
          h("p", {}, "Escolha o período e a ferramenta distribui a equipe e as músicas de cada culto, seguindo a orientação do pastor para os cultos solenes."),
          h("button", { class: "btn primario", onclick: novaEscala }, icone("mais"), "Criar escala")));
    }
    const avisos = avisosQueVem(escala);
    const porCampo = {};
    for (const a of avisos) {
      const k = `${a.ci}|${a.campo}`;
      if (!porCampo[k] || a.nivel === "erro") porCampo[k] = a;
    }
    const conta = contarAvisos(avisos);
    const ver = () => verAvisos(escala, avisos.slice().sort(porNivel));
    const estado = [
      conta.resolver.length ? h("button", { class: "btn", onclick: ver }, h("span", { class: `selo ${conta.temErro ? "erro" : "alerta"}` }, String(conta.resolver.length)), "a resolver") : null,
      conta.espera.length ? h("button", { class: "btn", onclick: ver, "aria-label": vagasTexto(conta.espera.length) }, h("span", { class: "selo neutro" }, String(conta.espera.length)), "aguardando") : null,
      !conta.resolver.length && !conta.espera.length ? h("span", { class: "selo ok selo-grande" }, icone("certo"), "Tudo certo") : null,
    ];
    // As setas andam entre as escalas atuais; numa escala do arquivo, entre as cumpridas.
    const cumprida = E.escalaCumprida(escala, hoje());
    const ordem = cumprida ? E.escalasArquivadas(state, hoje()).reverse() : E.escalasAtivas(state, hoje());
    const pos = ordem.indexOf(escala);
    const vizinha = (passo) => ordem[pos + passo];
    const seta = (passo, nomeIcone, texto) => {
      const v = vizinha(passo);
      return h("button", { class: "btn icone", disabled: !v || null, "aria-label": v ? `${texto}: ${E.formatarPeriodo(v.inicio, v.fim)}` : `Sem ${texto.toLowerCase()}`, onclick: () => { ui.escalaId = v.id; render(); } }, icone(nomeIcone));
    };
    const integrantes = integrantesDe(escala);

    // Um cartão por culto; cultos ligados (ex.: domingo 9h e 18h) dividem o mesmo cartão.
    const dias = [];
    escala.cultos.forEach((c, ci) => {
      if (E.liderDe(escala, c)) return;
      let d = dias.find((x) => x.data === c.data);
      if (!d) dias.push((d = { data: c.data, cultos: [] }));
      d.cultos.push(ci);
    });
    // Na escala em andamento, os dias já cumpridos ficam guardados (dá para ver tocando no botão).
    const passados = cumprida ? [] : dias.filter((d) => d.data < hoje());
    const visiveis = ui.verPassados ? dias : dias.filter((d) => !passados.includes(d));
    // No celular, só o próximo culto vem aberto; os outros mostram o resumo e abrem ao tocar.
    const idsVisiveis = visiveis.flatMap((d) => d.cultos.map((ci) => escala.cultos[ci].id));
    const proximo = visiveis.flatMap((d) => d.cultos).find((ci) => escala.cultos[ci].data >= hoje());
    const padraoAberto = (id) => !celular() || (proximo !== undefined && escala.cultos[proximo].id === id);
    const estaAberto = (id) => ui.abertos.has(id) || (!ui.fechados.has(id) && padraoAberto(id));
    const todosAbertos = idsVisiveis.every(estaAberto);
    const abrirTodos = (abrir) => {
      for (const id of idsVisiveis) {
        (abrir ? ui.abertos : ui.fechados).add(id);
        (abrir ? ui.fechados : ui.abertos).delete(id);
      }
      render();
    };

    return h("div", { class: "tela" },
      h("div", { class: "cabecalho" }, h("div", {}, h("h1", {}, "Escala"), h("p", { class: "muted so-largo" }, "Toque numa pessoa ou música para trocar; use + Pessoa e + Música para acrescentar.")),
        h("div", { class: "acoes" }, h("button", { class: "btn", onclick: novaEscala }, icone("calendarioMais"), "Nova escala"), h("button", { class: "btn texto", onclick: cultoEspecialNovo }, icone("mais"), "Culto especial"), botaoArquivo())),
      cumprida ? h("div", { class: "faixa info", role: "status" }, icone("arquivo"),
        h("span", {}, h("b", {}, "Escala cumprida."), " Ela fica guardada no arquivo e não aparece mais no início nem no calendário."),
        E.escalasAtivas(state, hoje()).length ? h("button", { class: "btn tonal", onclick: () => { ui.escalaId = E.escalasAtivas(state, hoje())[0].id; render(); } }, "Ver a escala atual") : null) : null,
      h("section", { class: "cartao" },
        h("div", { class: "seletor-escala" },
          seta(-1, "esq", "Escala anterior"),
          h("button", { class: "periodo", onclick: trocarEscala, "aria-label": `Escala de ${E.formatarPeriodo(escala.inicio, escala.fim)}. Trocar ou criar outra` },
            h("span", { class: "linha-status" }, h("span", { class: "rotulo" }, vigencia(escala)),
              seloSituacao(escala)),
            h("b", {}, E.formatarPeriodo(escala.inicio, escala.fim), icone("baixo")),
            h("span", { class: "small muted num" }, `${escala.cultos.length} ${escala.cultos.length === 1 ? "culto" : "cultos"} · ${dias.length} ${dias.length === 1 ? "dia" : "dias"} · ${integrantes.length} integrantes`)),
          seta(1, "dir", "Próxima escala"),
          h("button", { class: "btn icone", "aria-label": "Mais opções da escala", onclick: () => opcoesEscala(escala) }, icone("opcoes"))),
        h("div", { class: "resumo" },
          !cumprida && !publicada(escala) ? h("button", { class: "btn primario", onclick: () => publicarEscala(escala) }, icone("enviar"), "Publicar") : null,
          h("button", { class: "btn zap", onclick: () => enviarWhatsApp(escala) }, icone("whatsapp"), "Enviar no WhatsApp"),
          cumprida ? null : estado)),
      h("div", { class: "barra-dias" },
        passados.length ? h("button", { class: "btn texto", "aria-expanded": String(!!ui.verPassados), onclick: () => { ui.verPassados = !ui.verPassados; render(); } },
          icone("arquivo"), ui.verPassados ? "Ocultar os dias que já passaram" : `${passados.length} ${passados.length === 1 ? "dia já cumprido" : "dias já cumpridos"} · ver`) : h("span"),
        idsVisiveis.length > 1 ? h("button", { class: "btn texto", onclick: () => abrirTodos(!todosAbertos) }, icone(todosAbertos ? "cima" : "baixo"), todosAbertos ? "Resumir todos" : "Abrir todos") : null),
      visiveis.length ? null : h("div", { class: "estado-vazio" }, h("p", {}, "Todos os dias desta escala já passaram.")),
      h("div", { class: "dias" }, visiveis.map((d) => {
        const [semana, resto] = E.formatarData(d.data, "longa").split(", ");
        const jaFoi = passados.includes(d);
        return h("section", { class: `dia${jaFoi ? " passado" : ""}`, "aria-label": E.formatarData(d.data, "longa") },
          h("h2", {}, h("span", {}, h("b", {}, semana), resto ? `, ${resto}` : ""), d.data === hoje() ? h("span", { class: "selo info" }, "Hoje") : jaFoi ? h("span", { class: "selo neutro" }, "Cumprido") : null),
          h("div", { class: `cultos-do-dia${d.cultos.length > 1 ? " dois" : ""}` }, d.cultos.map((ci) => cartaoCulto(escala, ci, porCampo, estaAberto(escala.cultos[ci].id)))));
      })));
  }

  /** Abre ou resume o cartão do culto. */
  function alternarCulto(id, abrir) {
    (abrir ? ui.abertos : ui.fechados).add(id);
    (abrir ? ui.fechados : ui.abertos).delete(id);
    render();
  }

  /** "vocal ×2, violão, teclado": as funções que ainda não têm ninguém. */
  function faltamNoCulto(culto) {
    const conta = {};
    for (const v of culto.equipe) if (!v.pessoaId) conta[v.funcao] = (conta[v.funcao] || 0) + 1;
    return Object.entries(conta).map(([f, n]) => `${E.nomeFuncao(state, f).toLowerCase()}${n > 1 ? ` ×${n}` : ""}`).join(", ");
  }

  function cartaoCulto(escala, ci, porCampo, aberto) {
    const culto = escala.cultos[ci];
    const seguidores = escala.cultos.filter((c) => E.liderDe(escala, c) === culto);
    const grupo = [culto, ...seguidores];
    const aviso = (campo) => porCampo[`${ci}|${campo}`];
    const fixo = new Set(culto.travados || []);
    const cabecalho = h("header", { class: "culto-cab" },
      h("div", { class: "horarios" },
        grupo.map((x) => h("div", { class: "horario" }, x.hora ? h("span", { class: "hora" }, x.hora) : null, h("h3", {}, x.nome))),
        culto.solene || culto.avulso ? h("div", { class: "selos" },
          culto.solene ? h("span", { class: "selo solene" }, "Culto solene") : null,
          culto.avulso ? h("span", { class: "selo neutro" }, "Extra") : null) : null),
      h("div", { class: "acoes-cab" },
        h("button", { class: "btn icone", "aria-expanded": String(aberto), "aria-label": `${aberto ? "Resumir" : "Abrir"} ${culto.nome}`, onclick: () => alternarCulto(culto.id, !aberto) }, icone(aberto ? "cima" : "baixo")),
        h("button", { class: "btn icone", "aria-label": `Opções do culto ${culto.nome}`, onclick: () => opcoesCulto(escala, ci) }, icone("opcoes"))));

    if (!aberto) {
      const vagas = culto.equipe.length;
      const cheias = culto.equipe.filter((v) => v.pessoaId).length;
      const nomes = [...new Set(culto.equipe.map((v) => v.pessoaId).filter(Boolean))].map((id) => porId(state.pessoas, id)).filter(Boolean);
      const musicasOk = culto.musicas.filter((m) => m.id).length;
      const faltam = faltamNoCulto(culto);
      const problemas = Object.entries(porCampo).filter(([k, a]) => k.startsWith(`${ci}|`) && a.nivel !== "espera").length;
      return h("article", { class: "cartao culto resumido", id: `culto-${culto.id}`, "aria-label": `${grupo.map((x) => `${x.nome} às ${x.hora}`).join(" e ")}, resumido` },
        cabecalho,
        h("button", { class: "resumo-culto", onclick: () => alternarCulto(culto.id, true), "aria-label": `Abrir ${culto.nome} para editar` },
          h("span", { class: "linha-resumo" }, h("b", {}, "Equipe"), h("span", { class: "num" }, `${cheias}/${vagas}`),
            h("span", { class: "nomes-resumo" }, nomes.length ? nomes.map((p) => p.nome.split(" ")[0]).join(", ") : "ninguém ainda")),
          faltam ? h("span", { class: "linha-resumo falta" }, h("b", {}, "Faltam"), h("span", {}, faltam)) : null,
          h("span", { class: "linha-resumo" }, h("b", {}, "Músicas"), h("span", { class: "num" }, `${musicasOk}/${culto.musicas.length}`),
            h("span", { class: "nomes-resumo" }, culto.musicas.map((v) => porId(state.musicas, v.id)).filter(Boolean).map((m) => m.titulo || `SH ${m.numero}`).join(" · ") || "a definir")),
          problemas ? h("span", { class: "selo erro a-esquerda" }, `${problemas} a resolver`) : null,
          h("span", { class: "abrir" }, "Toque para abrir e editar", icone("baixo"))));
    }

    // Qual lista de músicas está à mostra (num cartão com dois horários).
    const mostrado = porId(grupo, ui.ordemDe[culto.id]) || culto;
    const mci = escala.cultos.indexOf(mostrado);
    // Seguidor "só de ordem": repete as músicas do líder. Com músicas próprias, é editado como um culto à parte.
    const proprias = mostrado !== culto && !!mostrado.musicasProprias;
    const ehSeguidor = mostrado !== culto && !proprias;
    const fixoM = new Set(mostrado.travados || []);
    const avisoM = (campo) => porCampo[`${mci}|${campo}`];

    const equipe = E.equipePorFuncao(culto).map((g) => h("div", { class: "funcao" },
      h("span", {}, seloFuncao(g.funcao), E.nomeFuncao(state, g.funcao)),
      h("div", { class: "chips" }, g.vagas.map((v) => {
        const p = porId(state.pessoas, v.pessoaId);
        const a = aviso(`e:${v.si}`);
        return h("button", {
          class: `pessoa${p ? "" : " vazia"}`, "data-nivel": a ? a.nivel : null, title: a ? a.msg : null,
          "aria-label": `${E.nomeFuncao(state, g.funcao)}: ${p ? p.nome : "a definir"}${a ? `. ${a.msg}` : ""}`,
          onclick: () => escolherPessoa(escala, ci, v.si),
        }, p ? avatar(p) : null, p ? p.nome : a && a.nivel === "espera" ? "aguardando" : "a definir",
          p && a && a.nivel !== "espera" ? h("span", { class: "aviso-i", "aria-hidden": "true" }, icone("alerta")) : null,
          fixo.has(`e:${v.si}`) ? icone("pino") : null);
      }))));

    const musicas = mostrado.musicas.map((vaga, k) => {
      const m = porId(state.musicas, vaga.id);
      const a = ehSeguidor ? null : avisoM(`m:${k}`);
      const tags = m ? (m.tags || []).filter((t) => ["trinitario", "cristocentrico", "doutrinario"].includes(t)).map((t) => E.nomeTag(state, t)).join(" · ") : "";
      const nome = m ? E.rotuloMusica(m) : "música";
      const momento = E.momentoDaMusica(mostrado, k);
      const vizinho = (d) => mostrado.musicas[k + d] && mostrado.musicas[k + d].tipo === vaga.tipo;
      return h("li", {},
        h("button", {
          class: `musica${m ? "" : " vazia"}`, "data-nivel": a ? a.nivel : null, title: a ? a.msg : null,
          "aria-label": `${momento.nome}: ${m ? E.rotuloMusica(m) : "a definir"}${a ? `. ${a.msg}` : ""}`,
          onclick: () => (ehSeguidor ? escolherOrdem(escala, mci, k, culto) : escolherMusica(escala, mci, k)),
        },
          mostrado.solene ? h("span", { class: "momento", "data-momento": momento.id }, momento.nome) : null,
          h("b", {}, m ? E.rotuloMusica(m) : `${E.nomeTipo(vaga.tipo)} a definir`),
          h("span", { class: "fixa" }, !ehSeguidor && fixoM.has(`m:${k}`) ? icone("pino") : null),
          h("span", { class: "sub" }, [E.nomeTipo(vaga.tipo), m && m.tom ? `tom ${m.tom}` : "", tags, a ? a.msg : ""].filter(Boolean).join(" · "))),
        h("span", { class: "ordem" },
          h("button", { class: "btn icone", "aria-label": `Subir ${nome}`, disabled: !vizinho(-1) || null, onclick: () => mudou(() => E.moverMusica(mostrado, k, -1)) }, icone("cima")),
          h("button", { class: "btn icone", "aria-label": `Descer ${nome}`, disabled: !vizinho(1) || null, onclick: () => mudou(() => E.moverMusica(mostrado, k, 1)) }, icone("baixo"))));
    });

    const notas = grupo.filter((x) => x.obs);
    return h("article", { class: "cartao culto", id: `culto-${culto.id}`, "aria-label": `${grupo.map((x) => `${x.nome} às ${x.hora}`).join(" e ")}` },
      cabecalho,
      h("div", { class: "bloco" },
        h("div", { class: "bloco-cab" }, h("span", { class: "rotulo" }, "Equipe"),
          h("button", { class: "btn texto mini", "aria-label": `Acrescentar pessoa em ${culto.nome}`, onclick: () => novaVagaPessoa(escala, ci) }, icone("mais"), "Pessoa")),
        equipe.length ? h("div", { class: "funcoes" }, equipe) : h("p", { class: "small muted" }, "Ninguém neste culto ainda.")),
      h("div", { class: "bloco" },
        h("div", { class: "bloco-cab" },
          h("span", { class: "rotulo" }, "Músicas"),
          h("div", { class: "acoes junto" },
            seguidores.length ? h("div", { class: "segmentado", role: "group", "aria-label": "Ver a ordem das músicas de qual culto" }, grupo.map((x) => h("button", {
              "aria-pressed": String(x === mostrado), onclick: () => { ui.ordemDe[culto.id] = x.id; render(); },
            }, x.hora || x.nome))) : null,
            ehSeguidor ? null : h("button", { class: "btn texto mini", "aria-label": `Acrescentar música em ${mostrado.nome}`, onclick: () => novaVagaMusica(escala, mci) }, icone("mais"), "Música"))),
        seguidores.map((sg) => h("label", { class: "interruptor chave-musicas" },
          h("span", {}, `Músicas diferentes às ${sg.hora}`,
            h("small", {}, sg.musicasProprias ? `A equipe é a mesma das ${culto.hora}; o repertório é escolhido à parte.` : `Desligado: às ${sg.hora} repetem as músicas das ${culto.hora}, só muda a ordem.`)),
          h("input", { type: "checkbox", role: "switch", checked: sg.musicasProprias || null, onchange: (e) => { ui.ordemDe[culto.id] = sg.id; musicasProprias(escala, escala.cultos.indexOf(sg), e.target.checked); } }))),
        proprias ? h("button", { class: "btn tonal mini a-esquerda", onclick: () => { mudou(() => E.sortearCulto(state, escala, mci)); avisar(`Músicas das ${mostrado.hora} sorteadas. As fixadas ficaram.`); } }, icone("sortear"), `Sortear outras músicas às ${mostrado.hora}`) : null,
        musicas.length ? h("ol", { class: "musicas" }, musicas) : h("p", { class: "small muted" }, "Nenhuma música neste culto ainda.")),
      notas.length ? h("div", { class: "bloco" }, notas.map((x) => h("p", { class: "nota" }, grupo.length > 1 ? `${x.hora}: ${x.obs}` : x.obs))) : null);
  }

  /** Liga ou desliga o repertório próprio do culto que repete outro (ex.: domingo à noite). */
  function musicasProprias(escala, ci, ligar) {
    const culto = escala.cultos[ci];
    const lider = E.liderDe(escala, culto);
    if (ligar) {
      mudou(() => { culto.musicasProprias = true; });
      avisar(`Às ${culto.hora} agora você escolhe as músicas à parte. Por enquanto estão iguais às das ${lider ? lider.hora : "manhã"}: toque numa para trocar ou sorteie outras.`);
    } else {
      comDesfazer(`As ${culto.hora} voltaram a repetir as músicas das ${lider ? lider.hora : "manhã"}.`, () => { delete culto.musicasProprias; culto.travados = (culto.travados || []).filter((t) => !t.startsWith("m:")); E.sincronizarEscala(escala); });
    }
  }

  function irParaCulto(id) {
    if (!ui.abertos.has(id)) { ui.abertos.add(id); ui.fechados.delete(id); render(); }
    const el = document.getElementById(`culto-${id}`);
    if (!el) return;
    el.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" });
    el.classList.add("destaque");
    setTimeout(() => el.classList.remove("destaque"), 1600);
  }

  function verAvisos(escala, avisos) {
    painel({
      titulo: "O que precisa de atenção",
      sub: "Toque num item para ir até o culto.",
      corpo: [["A resolver", avisos.filter((a) => a.nivel !== "espera")], ["Aguardando disponibilidade", avisos.filter((a) => a.nivel === "espera")]].filter(([, l]) => l.length).map(([titulo, l]) => [
        h("p", { class: "rotulo rotulo-grupo" }, `${titulo} · ${l.length}`),
        h("ul", { class: "avisos" }, l.map((a) => {
          const c = escala.cultos[a.ci];
          const alvo = (E.liderDe(escala, c) || c).id;
          return h("li", { class: a.nivel }, h("button", { onclick: () => { fecharAtual(true); setTimeout(() => irParaCulto(alvo), 60); } },
            h("span", { class: "ponto", "aria-hidden": "true" }),
            h("span", {}, h("b", {}, `${E.formatarData(c.data, "dia")} · ${c.nome}`), h("br"), h("span", { class: "small muted" }, a.msg))));
        }))]),
      foco: ".avisos button",
    });
  }

  /** Fixar: o campo não muda quando a escala ou o culto são sorteados de novo. */
  function interruptorFixo(culto, campo) {
    const fixo = (culto.travados || []).includes(campo);
    return h("label", { class: "interruptor" },
      h("span", {}, "Manter esta escolha", h("small", {}, "Não muda ao sortear de novo")),
      h("input", { type: "checkbox", role: "switch", checked: fixo, onchange: (e) => {
        mudou(() => {
          culto.travados = e.target.checked ? [...(culto.travados || []), campo] : (culto.travados || []).filter((t) => t !== campo);
          if (e.target.checked) marcarFixadoEm(culto, campo);
        });
      } }));
  }

  function fixar(culto, campo) {
    if (!(culto.travados || []).includes(campo)) culto.travados = [...(culto.travados || []), campo];
    marcarFixadoEm(culto, campo);
  }

  /** Quando a pessoa foi fixada: um "não posso" dela depois disso ainda a tira da vaga. */
  function marcarFixadoEm(culto, campo) {
    const [tipo, n] = campo.split(":");
    const vaga = tipo === "e" ? culto.equipe[Number(n)] : null;
    if (vaga && vaga.pessoaId) vaga.fixadoEm = new Date().toISOString();
  }

  function escolherPessoa(escala, ci, si) {
    const culto = escala.cultos[ci];
    const vaga = culto.equipe[si];
    const cands = E.candidatosPessoa(state, escala, ci, si).filter((c) => c.pessoa.id !== vaga.pessoaId);
    const saindo = porId(state.pessoas, vaga.pessoaId);
    // O primeiro disponível (titular) é o mais indicado: pode, serviu menos e não serve no culto anterior.
    const indicado = cands.find((c) => !c.bloqueio && !c.apoio) || null;
    const op = (c) => ({
      c, id: c.pessoa.id, rotulo: c.pessoa.nome,
      direita: c === indicado ? h("span", { class: "selo ok" }, "Mais indicado") : c.vezes ? `${c.vezes}× nesta escala` : "ainda não escalado",
      meta: c.bloqueio ? h("span", { class: "ruim" }, c.bloqueio)
        : c.motivos.map((m) => (m === "marcou que pode" ? h("span", { class: "texto-ok forte" }, m) : m)).flatMap((x, i) => (i ? [" · ", x] : [x])),
    });
    escolher({
      titulo: saindo ? `Substituir ${saindo.nome}` : E.nomeFuncao(state, vaga.funcao),
      sub: `${saindo ? `${E.nomeFuncao(state, vaga.funcao)} · ` : ""}${E.formatarData(culto.data, "longa")} · ${culto.nome} ${culto.hora || ""}`.trim(),
      topo: h("div", { class: "pilha pilha-2" },
        saindo ? h("p", { class: "small muted" }, "Em ordem: quem pode e serviu menos vem primeiro. Só esta vaga muda; o resto da escala fica igual.") : null,
        saindo && !indicado ? h("p", { class: "faixa alerta small", role: "note" }, "Ninguém desta função marcou que pode neste culto. Dá para escolher alguém da lista com restrição e confirmar com a pessoa pelo WhatsApp.") : null,
        h("div", { class: "barra-painel" },
          h("button", { class: "btn tonal", onclick: () => { fecharAtual(); mudou(() => E.sortearCampo(state, escala, ci, `e:${si}`)); } }, icone("sortear"), "Sortear outra pessoa"),
          h("button", { class: "btn perigo", onclick: () => { fecharAtual(); comDesfazer(`Vaga de ${E.nomeFuncao(state, vaga.funcao).toLowerCase()} tirada do culto.`, () => E.removerVaga(culto, si)); } }, icone("lixo"), "Tirar esta vaga")),
        interruptorFixo(culto, `e:${si}`)),
      atual: vaga.pessoaId,
      grupos: [
        { titulo: saindo ? "Podem cobrir a vaga" : "Disponíveis · quem serviu menos primeiro", itens: cands.filter((c) => !c.bloqueio && !c.apoio).map(op) },
        { titulo: "Só apoio", itens: cands.filter((c) => !c.bloqueio && c.apoio).map(op) },
        { titulo: "Com restrição", itens: cands.filter((c) => c.bloqueio).map(op) },
      ],
      filtros: { chave: "pessoa", opcoes: [
        { id: "todos", nome: "Todos", fn: () => true },
        { id: "posso", nome: "Marcaram \"posso\"", fn: (o) => o.c.disp === "sim" },
        { id: "livres", nome: "Ainda não escalados", fn: (o) => !o.c.vezes },
        { id: "titulares", nome: "Titulares", fn: (o) => !o.c.apoio },
      ] },
      vazio: "Deixar sem ninguém",
      aoEscolher: (id) => {
        const antes = vaga.pessoaId;
        mudou(() => { vaga.pessoaId = id; if (id) fixar(culto, `e:${si}`); });
        const entrou = porId(state.pessoas, id);
        if (!entrou || !saindo || antes === id) return;
        avisar(`${entrou.nome} entrou no lugar de ${saindo.nome}.`, { rotulo: "Avisar no WhatsApp", fazer: () => compartilharTexto(textoSubstituto(culto, vaga, entrou, saindo)) });
      },
    });
  }

  /** Mensagem para quem vai cobrir a vaga. */
  function textoSubstituto(culto, vaga, entrou, saindo) {
    const nome = entrou.nome.split(" ")[0];
    return `Olá, ${nome}! 🙏 Você foi escalado(a) como *${E.nomeFuncao(state, vaga.funcao)}* no *${culto.nome}* de ${E.formatarData(culto.data, "longa")}${culto.hora ? ` às ${culto.hora}` : ""}, no lugar de ${saindo.nome}. Pode confirmar?`;
  }

  function metaMusica(c) {
    const partes = [c.ultima ? `última vez ${E.formatarData(c.ultima, "curta")}` : "sem registro recente"];
    if (c.bloqueio) partes.push(h("span", { class: "ruim" }, ` · ${c.bloqueio}`));
    if (!c.atende) partes.push(h("span", { class: "ruim" }, ` · falta: ${c.faltam.map((t) => E.nomeTag(state, t)).join(", ")}`));
    return partes;
  }

  function escolherMusica(escala, ci, k) {
    const culto = escala.cultos[ci];
    const vaga = culto.musicas[k];
    const cands = E.candidatosMusica(state, escala, ci, k);
    const exigidas = E.exigidasDaVaga(state, culto, k);
    const momento = E.momentoDaMusica(culto, k);
    const usos = usosMusicas();
    const uso = (o) => usos[o.id] || SEM_USO;
    const op = (c) => {
      const st = E.subtemaDoHino(c.musica);
      const tema = E.temaDoHino(c.musica);
      return { c, id: c.musica.id, rotulo: E.rotuloMusica(c.musica), busca: `${c.musica.numero} ${c.musica.titulo} ${c.musica.autor} ${assuntoDe(c.musica)} ${E.tambemServeEm(c.musica).map((x) => x.nome).join(" ")}`, direita: [st ? st.nome : tema ? tema.nome : "", c.musica.tom ? `tom ${c.musica.tom}` : ""].filter(Boolean).join(" · "), meta: metaMusica(c) };
    };
    escolher({
      titulo: momento.id === "trinitario" || momento.id === "ofertorio" ? `${momento.nome} · Salmos e Hinos` : E.nomeTipo(vaga.tipo),
      sub: `${E.formatarData(culto.data, "longa")} · ${culto.nome}${exigidas.length ? ` · precisa ser ${exigidas.map((t) => E.nomeTag(state, t)).join(" e ")}` : momento.id === "ofertorio" ? " · qualquer Salmos e Hinos" : ""}`,
      topo: h("div", { class: "pilha pilha-2" },
        h("div", { class: "barra-painel" },
          h("button", { class: "btn tonal", onclick: () => { fecharAtual(); mudou(() => E.sortearCampo(state, escala, ci, `m:${k}`)); } }, icone("sortear"), "Sortear outra música"),
          h("button", { class: "btn perigo", onclick: () => { fecharAtual(); comDesfazer("Música tirada do culto.", () => E.removerMusica(culto, k)); } }, icone("lixo"), "Tirar esta música")),
        interruptorFixo(culto, `m:${k}`)),
      buscar: true,
      atual: vaga.id,
      grupos: [
        { titulo: exigidas.length ? "Seguem a orientação e não foram cantadas há pouco" : "Não foram cantadas há pouco", itens: cands.filter((c) => c.atende && !c.bloqueio).map(op) },
        { titulo: "Cantadas há pouco ou já neste culto", itens: cands.filter((c) => c.atende && c.bloqueio).map(op) },
        { titulo: momento.id === "trinitario" ? "Não são trinitários" : "Fora da orientação do culto solene", itens: cands.filter((c) => !c.atende).map(op) },
      ],
      filtros: { chave: `musica-${vaga.tipo}`, opcoes: [
        ...FILTROS_USO.map((f) => ({ id: f.id, nome: f.nome, fn: (o) => f.fn(uso(o)), ordem: f.id === "descanso" ? (a, b) => porMaisTempoSemTocar(uso(a), uso(b)) : null })),
        exigidas.length ? { id: "orientacao", nome: "Seguem a orientação", fn: (o) => o.c.atende } : null,
      ].filter(Boolean) },
      vazio: "Deixar a definir",
      aoEscolher: (id) => mudou(() => { E.colocarMusica(culto, k, id); if (id) fixar(culto, `m:${k}`); }),
    });
  }

  /** Acrescenta uma vaga (ex.: mais um vocal) e já abre a lista para escolher quem. */
  function novaVagaPessoa(escala, ci) {
    const culto = escala.cultos[ci];
    escolher({
      titulo: "Acrescentar pessoa",
      sub: `${E.formatarData(culto.data, "longa")} · ${culto.nome} · escolha a função`,
      grupos: [{ itens: state.funcoes.map((f) => {
        const n = culto.equipe.filter((v) => v.funcao === f.id).length;
        return { id: f.id, rotulo: f.nome, direita: n ? `${n} no culto` : "ninguém ainda" };
      }) }],
      aoEscolher: (funcao) => {
        if (!funcao) return;
        let si = -1;
        mudou(() => { si = E.adicionarVaga(culto, funcao); });
        if (si >= 0) setTimeout(() => escolherPessoa(escala, ci, si), 60);
      },
    });
  }

  /** Acrescenta uma música no fim da lista do culto e já abre o repertório. */
  function novaVagaMusica(escala, ci) {
    const culto = escala.cultos[ci];
    escolher({
      titulo: "Acrescentar música",
      sub: `${E.formatarData(culto.data, "longa")} · ${culto.nome}`,
      grupos: [{ itens: E.TIPOS_MUSICA.map((t) => ({ id: t.id, rotulo: t.nome, direita: `${culto.musicas.filter((m) => m.tipo === t.id).length} no culto` })) }],
      aoEscolher: (tipo) => {
        if (!tipo) return;
        let k = -1;
        mudou(() => { k = E.adicionarMusica(culto, tipo); });
        if (k >= 0) setTimeout(() => escolherMusica(escala, ci, k), 60);
      },
    });
  }

  /** No culto que repete outro, a escolha é só entre as músicas do dia: muda a ordem. */
  function escolherOrdem(escala, ci, k, lider) {
    const culto = escala.cultos[ci];
    const posicao = (id) => culto.musicas.findIndex((m) => m.id === id) + 1;
    escolher({
      titulo: `${k + 1}ª música às ${culto.hora}`,
      sub: "A música escolhida troca de lugar com a que está aqui.",
      atual: culto.musicas[k].id,
      grupos: [{ itens: lider.musicas.filter((m) => m.id).map((m) => ({ id: m.id, rotulo: E.rotuloMusica(porId(state.musicas, m.id)), direita: `agora é a ${posicao(m.id)}ª` })) }],
      aoEscolher: (id) => mudou(() => { if (id) E.colocarMusica(culto, k, id); }),
    });
  }

  function opcoesCulto(escala, ci) {
    const culto = escala.cultos[ci];
    const seguidores = escala.cultos.filter((c) => E.liderDe(escala, c) === culto);
    const tirar = (todos, so) => {
      fecharAtual();
      const alvo = so || culto;
      const quando = `${E.formatarData(alvo.data, "dia")}${so ? ` às ${so.hora}` : ""}`;
      comDesfazer(todos ? `${quando}: cultos tirados da escala.` : `${alvo.nome} (${quando}) saiu da escala.`, () => { E.tirarCulto(escala, escala.cultos.indexOf(alvo), todos); });
    };
    const obs = [culto, ...seguidores].map((x) => ({ x, campo: h("textarea", { id: `obs-${x.id}`, rows: 2, placeholder: "Ensaio, roupa, avisos para a equipe…", value: x.obs || "" }) }));
    painel({
      titulo: culto.nome,
      sub: `${E.formatarData(culto.data, "longa")}${culto.hora ? ` · ${culto.hora}` : ""}`,
      corpo: [
        h("button", { class: "btn zap largo", onclick: () => { fecharAtual(true); enviarWhatsApp(escala, culto.data); } }, icone("whatsapp"), `Copiar ou enviar só ${[0, 6].includes(E.diaSemana(culto.data)) ? "o" : "a"} ${E.DIAS[E.diaSemana(culto.data)].toLowerCase()} (${E.formatarData(culto.data, "curta")})`),
        h("button", { class: "btn largo", onclick: () => modoEnsaio(escala, culto, 0) }, icone("livro"), "Modo ensaio: letras em sequência"),
        h("button", { class: "btn tonal largo", onclick: () => { fecharAtual(); mudou(() => E.sortearCulto(state, escala, ci)); avisar("Culto sorteado de novo. O que estava fixado foi mantido."); } }, icone("sortear"), "Sortear este culto de novo"),
        obs.map(({ x, campo }) => h("label", { class: "campo" }, obs.length > 1 ? `Observação · ${x.hora}` : "Observação para a equipe", campo)),
        h("button", { class: "btn largo", onclick: () => { fecharAtual(true); cultoEspecialNovo(culto.data); } }, icone("mais"), "Culto especial neste dia"),
        h("div", { class: "pilha", style: "gap:var(--e-2);border-top:1px solid var(--line);padding-top:var(--e-3)" },
          h("span", { class: "small muted" }, culto.avulso ? "Remover não apaga a escala: só este culto extra sai." : "Para dias em que o culto da semana não acontece (ex.: virou culto especial). Ao sortear a escala de novo, ele não volta."),
          seguidores.length
            ? [h("button", { class: "btn perigo largo", onclick: () => tirar(true) }, icone("lixo"), `Tirar o dia da escala (${[culto, ...seguidores].map((x) => x.hora).join(" e ")})`),
              ...seguidores.map((sg) => h("button", { class: "btn perigo largo", onclick: () => tirar(false, sg) }, icone("lixo"), `Tirar só o culto das ${sg.hora}`))]
            : h("button", { class: "btn perigo largo", onclick: () => tirar(false) }, icone("lixo"), culto.avulso ? "Remover este culto extra" : "Tirar este culto da escala")),
      ],
      rodape: (fechar) => [h("button", { class: "btn primario", onclick: () => { fechar(); mudou(() => obs.forEach(({ x, campo }) => { x.obs = campo.value.trim(); })); } }, "Salvar")],
      foco: ".btn.tonal",
    });
  }

  function opcoesEscala(escala) {
    const itens = [
      h("div", { class: "campo" }, "Situação",
        h("div", { class: "segmentado pilha", role: "group", "aria-label": "Situação da escala" },
          h("button", { "aria-pressed": String(!publicada(escala)), onclick: () => { fecharAtual(); mudou(() => { escala.status = "rascunho"; }); avisar("A escala voltou a rascunho: a equipe deixa de vê-la."); } }, "Rascunho"),
          h("button", { "aria-pressed": String(publicada(escala)), onclick: () => { fecharAtual(); publicarEscala(escala); } }, "Publicada")),
        h("span", { class: "ajuda" }, "Rascunho: só a liderança vê. Publicada: cada integrante vê onde vai servir.")),
      h("button", {
        class: "btn tonal largo", onclick: () => {
          fecharAtual();
          const nova = E.gerarEscala(state, { inicio: escala.inicio, fim: escala.fim }, escala);
          comDesfazer(`Escala sorteada de novo. O que estava fixado foi mantido.${avisoVazias(nova)}`, () => {
            state.escalas[state.escalas.indexOf(escala)] = nova;
          });
        },
      }, icone("sortear"), "Sortear a escala de novo"),
      h("button", {
        class: "btn largo", onclick: () => {
          fecharAtual();
          comDesfazer("Escala esvaziada. Toque em cada vaga para escolher.", () => E.esvaziarEscala(escala));
        },
      }, icone("editar"), "Esvaziar para montar à mão"),
      h("button", { class: "btn largo", onclick: () => cultoExtra(escala) }, icone("mais"), "Adicionar culto extra"),
      h("button", { class: "btn largo", onclick: () => quantasVezes(escala) }, icone("pessoas"), "Quantas vezes cada um serve"),
      h("button", { class: "btn largo", onclick: () => { fecharAtual(); setTimeout(() => window.print(), 50); } }, icone("imprimir"), "Imprimir"),
      h("button", {
        class: "btn perigo largo", onclick: () => {
          fecharAtual();
          comDesfazer("Escala excluída.", () => { state.escalas = state.escalas.filter((e) => e !== escala); ui.escalaId = null; garantirEscalaAtual(); });
        },
      }, icone("lixo"), "Excluir esta escala"),
    ];
    painel({ titulo: "Opções da escala", sub: E.formatarPeriodo(escala.inicio, escala.fim), corpo: h("div", { class: "pilha pilha-3" }, itens), foco: ".btn.tonal" });
  }

  function linhaEscala(e) {
    const cumprida = E.escalaCumprida(e, hoje());
    const erros = cumprida ? 0 : contarAvisos(avisosQueVem(e)).resolver.length;
    const sub = cumprida
      ? `Cumprida · ${e.cultos.length} ${e.cultos.length === 1 ? "culto" : "cultos"}`
      : `${vigencia(e)} · ${publicada(e) ? "Publicada" : "Rascunho"}${erros ? ` · ${erros} a resolver` : ""}`;
    return h("li", {}, h("button", { class: "linha", "aria-current": String(e.id === ui.escalaId), onclick: () => { fecharAtual(true); ui.escalaId = e.id; irPara("escala"); window.scrollTo({ top: 0 }); } },
      h("span", { class: "avatar", "aria-hidden": "true" }, icone(cumprida ? "arquivo" : "calendario")),
      h("span", {}, h("span", { class: "titulo" }, E.formatarPeriodo(e.inicio, e.fim)), h("br"), h("span", { class: "sub" }, sub)),
      e.id === ui.escalaId ? h("span", { class: "selo ok" }, "Aberta") : h("span")));
  }

  function trocarEscala() {
    const ativas = E.escalasAtivas(state, hoje());
    const cumpridas = E.escalasArquivadas(state, hoje());
    painel({
      titulo: "Escalas",
      corpo: [
        h("button", { class: "btn primario largo", onclick: novaEscala }, icone("mais"), "Nova escala"),
        h("button", { class: "btn tonal largo", onclick: () => { fecharAtual(true); cultoEspecialNovo(); } }, icone("mais"), "Culto especial (Natal, aniversário…)"),
        ativas.length ? h("ul", { class: "lista cartao" }, ativas.map(linhaEscala)) : h("p", { class: "muted" }, "Nenhuma escala em andamento."),
        cumpridas.length ? h("button", { class: "btn tonal largo", onclick: () => { fecharAtual(true); verArquivo(); } }, icone("arquivo"), `Arquivo · ${cumpridas.length} ${cumpridas.length === 1 ? "escala cumprida" : "escalas cumpridas"}`) : null,
      ],
      foco: ".btn.primario",
    });
  }

  /** Escalas cumpridas: guardadas para consulta, fora do início e do calendário. */
  function verArquivo() {
    const cumpridas = E.escalasArquivadas(state, hoje());
    painel({
      titulo: "Arquivo de escalas",
      sub: "Escalas que já foram cumpridas. Toque para ver como foi.",
      corpo: cumpridas.length ? h("ul", { class: "lista cartao" }, cumpridas.map(linhaEscala)) : h("p", { class: "muted" }, "Nenhuma escala cumprida ainda."),
      foco: ".linha",
    });
  }

  function botaoArquivo() {
    const n = E.escalasArquivadas(state, hoje()).length;
    return n ? h("button", { class: "btn texto", onclick: verArquivo }, icone("arquivo"), `Arquivo (${n})`) : null;
  }

  function novaEscala() {
    const f = { tipo: "quinzenal", inicio: proximoDomingo(), mes: proximoMes(), fim: "", modo: "sortear" };
    const corpo = h("div", { class: "pilha pilha-4" });
    const periodo = () => {
      if (f.tipo === "mensal") return { inicio: `${f.mes}-01`, fim: E.fimDoMes(f.mes) };
      if (f.tipo === "quinzenal") return { inicio: f.inicio, fim: E.somarDias(f.inicio, 13) };
      return { inicio: f.inicio, fim: f.fim && f.fim >= f.inicio ? f.fim : E.somarDias(f.inicio, 13) };
    };
    let botao = null;
    const desenhar = () => {
      const p = periodo();
      const qtd = E.listarOcorrencias(state.cultos, p.inicio, p.fim).length;
      const tipo = (id, nome) => h("button", { "aria-pressed": String(f.tipo === id), onclick: () => { f.tipo = id; desenhar(); } }, nome);
      const modo = (id, nome, ic) => h("button", { "aria-pressed": String(f.modo === id), onclick: () => { f.modo = id; desenhar(); } }, icone(ic), nome);
      corpo.replaceChildren(
        h("div", { class: "campo" }, "Como montar",
          h("div", { class: "segmentado pilha", role: "group", "aria-label": "Como montar" }, modo("sortear", "Sortear", "sortear"), modo("zero", "Do zero", "editar")),
          h("span", { class: "ajuda" }, f.modo === "zero" ? "Os cultos vêm com as vagas vazias; você escolhe cada pessoa e cada música." : E.soQuemPode(state) ? "O app distribui a equipe só com quem marcou \"posso\" em cada dia na disponibilidade (Agenda), e escolhe as músicas. Onde ninguém marcou, a vaga fica vazia." : "O app distribui a equipe e as músicas; depois dá para trocar qualquer uma.")),
        h("div", { class: "segmentado pilha", role: "group", "aria-label": "Período" }, tipo("quinzenal", "Quinzenal"), tipo("mensal", "Mensal"), tipo("personalizado", "Outro")),
        f.tipo === "mensal"
          ? h("label", { class: "campo" }, "Mês", h("input", { type: "month", id: "nova-mes", value: f.mes, onchange: (e) => { f.mes = e.target.value || f.mes; desenhar(); } }))
          : h("div", { class: "grade-campos" },
              h("label", { class: "campo" }, f.tipo === "quinzenal" ? "Começa em" : "De", h("input", { type: "date", id: "nova-inicio", value: f.inicio, onchange: (e) => { f.inicio = e.target.value || f.inicio; desenhar(); } })),
              f.tipo === "personalizado" ? h("label", { class: "campo" }, "Até", h("input", { type: "date", id: "nova-fim", value: p.fim, min: f.inicio, onchange: (e) => { f.fim = e.target.value; desenhar(); } })) : null),
        h("p", { class: "muted" }, `${E.formatarPeriodo(p.inicio, p.fim)} · ${qtd} ${qtd === 1 ? "culto" : "cultos"}`));
      if (botao) { botao.disabled = qtd === 0; botao.textContent = f.modo === "zero" ? "Criar escala vazia" : "Gerar escala"; }
    };
    desenhar();
    painel({
      titulo: "Nova escala",
      sub: "A equipe e as músicas são distribuídas automaticamente; depois é só ajustar.",
      corpo,
      rodape: (fechar) => [botao = h("button", {
        class: "btn primario", onclick: () => {
          const p = periodo();
          const esc = E.gerarEscala(state, { inicio: p.inicio, fim: p.fim, tipo: f.tipo, vazia: f.modo === "zero" });
          fechar(true);
          ui.tela = "escala";
          mudou(() => { state.escalas.push(esc); ui.escalaId = esc.id; state.pedido = null; });
          window.scrollTo({ top: 0 });
          if (f.modo === "zero") avisar(`Escala criada com ${esc.cultos.length} cultos vazios. Toque em cada vaga para escolher.`);
          else resumoGerada(esc);
        },
      }, "Gerar escala")],
      foco: ".segmentado button",
    });
    desenhar();
  }

  /**
   * Culto em dia especial (Natal, aniversário da igreja…), em qualquer data — mesmo fora de qualquer
   * escala em aberto. Entra na escala do período, se houver uma; senão, ganha uma escala só daquele dia.
   */
  /** Entrada da liderança: o PIN é conferido no servidor e fica guardado neste aparelho. */
  function entrarLideranca() {
    const f = { pin: "" };
    const msg = h("p", { class: "muted", role: "status" });
    painel({
      titulo: "Entrar como liderança",
      sub: "Só quem organiza a escala tem PIN. Os demais marcam a disponibilidade sem PIN.",
      corpo: h("div", { class: "pilha pilha-4" },
        h("label", { class: "campo" }, "PIN", h("input", { type: "password", id: "lider-pin", inputmode: "numeric", autocomplete: "current-password", maxlength: 8, oninput: (e) => { f.pin = e.target.value.replace(/\D/g, ""); } })), msg),
      foco: "#lider-pin",
      rodape: (fechar) => [h("button", {
        class: "btn primario", onclick: async () => {
          if (!/^\d{4,8}$/.test(f.pin)) return erroNoCampo("#lider-pin", "Digite o PIN de 4 a 8 números.");
          msg.textContent = "Conferindo…";
          try {
            const r = await servidor.user.entrar(f.pin);
            fechar();
            ui.coordena = true;
            avisar(r.nome ? `Bem-vindo, ${r.nome}.` : "Pronto.");
            irPara("inicio");
          } catch (e) {
            msg.textContent = e.code === "pin" ? "PIN incorreto." : "Não consegui falar com o servidor. Tente de novo.";
          }
        },
      }, "Entrar")],
    });
  }

  function sairLideranca() {
    if (servidor && servidor.user.sair) servidor.user.sair();
    location.reload();
  }

  function cultoEspecialNovo(dataInicial) {
    const modelos = state.cultos;
    const f = { data: typeof dataInicial === "string" ? dataInicial : "", hora: "19:00", nome: "", solene: false, sortear: true, cultoId: (modelos[0] || {}).id };
    const doModelo = () => { const m = porId(modelos, f.cultoId); if (m) { f.hora = m.hora; f.solene = !!m.solene; } };
    doModelo();
    const corpo = h("div", { class: "pilha pilha-4" });
    const desenhar = () => corpo.replaceChildren(
      h("label", { class: "campo" }, "Nome", h("input", { type: "text", id: "esp-nome", placeholder: "Ex.: Culto de Natal, Aniversário da igreja", value: f.nome, oninput: (e) => { f.nome = e.target.value; } })),
      h("div", { class: "grade-campos" },
        h("label", { class: "campo" }, "Data", h("input", { type: "date", id: "esp-data", value: f.data, onchange: (e) => { f.data = e.target.value; } })),
        h("label", { class: "campo" }, "Hora", h("input", { type: "time", id: "esp-hora", value: f.hora, onchange: (e) => { f.hora = e.target.value; } }))),
      h("label", { class: "campo" }, "Equipe e músicas como no culto", h("select", { id: "esp-modelo", onchange: (e) => { f.cultoId = e.target.value; doModelo(); desenhar(); } },
        modelos.map((m) => h("option", { value: m.id, selected: m.id === f.cultoId || null }, `${m.nome} (${E.DIAS_CURTOS[m.diaSemana]} ${m.hora})`)))),
      h("label", { class: "interruptor" }, h("span", {}, "Culto solene", h("small", {}, "Aplica a liturgia (trinitário, ofertório) e a orientação do pastor às músicas")), h("input", { type: "checkbox", role: "switch", checked: f.solene, onchange: (e) => { f.solene = e.target.checked; } })),
      h("label", { class: "interruptor" }, h("span", {}, "Já sortear equipe e músicas", h("small", {}, "Desligado: o culto vem vazio para escolher à mão")), h("input", { type: "checkbox", role: "switch", checked: f.sortear, onchange: (e) => { f.sortear = e.target.checked; } })));
    desenhar();
    painel({
      titulo: "Culto especial",
      sub: "Para datas que não seguem a semana: Natal, aniversário da igreja, ação de graças… Pode ser qualquer data.",
      corpo,
      rodape: (fechar) => [h("button", {
        class: "btn primario", onclick: () => {
          if (!f.nome.trim()) return erroNoCampo("#esp-nome", "Dê um nome ao culto.");
          if (!f.data) return erroNoCampo("#esp-data", "Escolha a data.");
          fechar(true);
          let resultado = null;
          mudou(() => { resultado = E.cultoEspecial(state, { ...f, nome: f.nome.trim(), vazia: !f.sortear }); garantirEscalaAtual(); });
          ui.escalaId = resultado.escala.id;
          avisar(resultado.nova ? `Escala criada só para ${f.nome.trim()}.` : `${f.nome.trim()} entrou na escala de ${E.formatarPeriodo(resultado.escala.inicio, resultado.escala.fim)}.`);
          irPara("escala");
          const c = resultado.escala.cultos[resultado.ci];
          if (c) setTimeout(() => irParaCulto(c.id), 80);
        },
      }, "Adicionar")],
      foco: "#esp-nome",
    });
  }

  function cultoExtra(escala) {
    const modelos = state.cultos;
    const f = { data: escala.inicio, cultoId: (modelos[0] || {}).id, nome: "", hora: "19:00", solene: false, sortear: true };
    const doModelo = () => { const m = porId(modelos, f.cultoId); if (m) { f.hora = m.hora; f.solene = !!m.solene; } };
    doModelo();
    const corpo = h("div", { class: "pilha pilha-4" });
    const desenhar = () => corpo.replaceChildren(
      h("label", { class: "campo" }, "Nome", h("input", { type: "text", id: "ex-nome", placeholder: "Ex.: Culto de Natal", value: f.nome, oninput: (e) => { f.nome = e.target.value; } })),
      h("div", { class: "grade-campos" },
        h("label", { class: "campo" }, "Data", h("input", { type: "date", id: "ex-data", value: f.data, onchange: (e) => { f.data = e.target.value; } })),
        h("label", { class: "campo" }, "Hora", h("input", { type: "time", id: "ex-hora", value: f.hora, onchange: (e) => { f.hora = e.target.value; } }))),
      h("label", { class: "campo" }, "Equipe e músicas como no culto", h("select", { id: "ex-modelo", onchange: (e) => { f.cultoId = e.target.value; doModelo(); desenhar(); } },
        modelos.map((m) => h("option", { value: m.id, selected: m.id === f.cultoId || null }, `${m.nome} (${E.DIAS_CURTOS[m.diaSemana]} ${m.hora})`)))),
      h("label", { class: "interruptor" }, h("span", {}, "Culto solene", h("small", {}, "Aplica a orientação do pastor às músicas")), h("input", { type: "checkbox", role: "switch", checked: f.solene, onchange: (e) => { f.solene = e.target.checked; } })),
      h("label", { class: "interruptor" }, h("span", {}, "Já sortear equipe e músicas", h("small", {}, "Desligado: o culto vem vazio para escolher à mão")), h("input", { type: "checkbox", role: "switch", checked: f.sortear, onchange: (e) => { f.sortear = e.target.checked; } })));
    desenhar();
    painel({
      titulo: "Culto extra",
      sub: "Para datas especiais: Natal, aniversário da igreja, ação de graças…",
      corpo,
      rodape: (fechar) => [h("button", {
        class: "btn primario", onclick: () => {
          if (!f.nome.trim()) return erroNoCampo("#ex-nome", "Dê um nome ao culto.");
          if (!f.data) return erroNoCampo("#ex-data", "Escolha a data.");
          fechar(true);
          let ci = 0;
          mudou(() => { ci = E.adicionarCultoExtra(state, escala, { ...f, nome: f.nome.trim(), vazia: !f.sortear }); });
          const c = escala.cultos[ci];
          if (c) setTimeout(() => irParaCulto(c.id), 60);
        },
      }, "Adicionar")],
      foco: "#ex-nome",
    });
  }

  function quantasVezes(escala) {
    painel({
      titulo: "Quantas vezes cada um serve",
      sub: `${E.formatarPeriodo(escala.inicio, escala.fim)} · domingo de manhã e à noite contam como uma vez`,
      corpo: h("table", {},
        h("thead", {}, h("tr", {}, h("th", {}, "Pessoa"), h("th", {}, "Vezes"), h("th", {}, "Funções"))),
        h("tbody", {}, E.resumoPessoas(state, escala).map((l) => h("tr", {},
          h("td", {}, h("b", {}, l.pessoa.nome)),
          h("td", { class: "num" }, String(l.total)),
          h("td", { class: "small muted" }, Object.entries(l.funcoes).map(([f, n]) => `${E.nomeFuncao(state, f)} ${n}×`).join(", ") || "—"))))),
    });
  }

  /** Prévia editável do texto da escala; nada é enviado sem o toque em Copiar ou Abrir no WhatsApp. */
  /** Texto da escala para o WhatsApp; com `data`, só os cultos daquele dia. */
  function enviarWhatsApp(escala, data) {
    let links = false;
    let editado = false;
    const doDia = (a) => !data || (escala.cultos[a.ci] && escala.cultos[a.ci].data === data);
    const erros = E.validarEscala(state, escala).filter((a) => a.nivel !== "alerta" && doDia(a)).length; // o que vai como "a definir"
    const area = h("textarea", { class: "texto", id: "texto-whatsapp", "aria-label": "Texto da escala para enviar", spellcheck: "false", oninput: () => { editado = true; } });
    const atualizar = () => { area.value = E.textoWhatsApp(state, escala, { links, data }); editado = false; };
    atualizar();
    const abrir = async () => {
      const texto = area.value.trim();
      if (!texto) return avisar("O texto está vazio.");
      if (navigator.share && celular()) {
        try { await navigator.share({ text: texto }); } catch (e) { if (e && e.name !== "AbortError") copiar(texto, area); }
        return;
      }
      const janela = window.open(`https://wa.me/?text=${encodeURIComponent(texto)}`, "_blank", "noopener");
      if (!janela) copiar(texto, area);
    };
    painel({
      titulo: data ? "Compartilhar este dia" : "Compartilhar a escala",
      sub: `${data ? E.formatarData(data, "longa") : E.formatarPeriodo(escala.inicio, escala.fim)} · confira e, se quiser, edite antes de enviar.`,
      corpo: [
        erros ? h("div", { class: "faixa alerta" }, icone("alerta"), h("span", {}, `${erros} ${erros === 1 ? "item ainda está" : "itens ainda estão"} a definir e ${erros === 1 ? "vai" : "vão"} assim no texto.`),
          h("button", { class: "btn mini", onclick: () => { fecharAtual(true); verAvisos(escala, E.validarEscala(state, escala).filter(doDia)); } }, "Ver")) : null,
        h("label", { class: "interruptor" }, h("span", {}, "Incluir links do YouTube", h("small", {}, "Para a equipe ensaiar")),
          h("input", { type: "checkbox", role: "switch", id: "com-links", onchange: (e) => {
            links = e.target.checked;
            if (editado) avisar("O texto foi refeito com a nova opção; suas edições saíram.");
            atualizar();
          } })),
        area,
      ],
      rodape: () => [
        h("button", { class: "btn", onclick: () => copiar(area.value, area) }, icone("copiar"), "Copiar"),
        h("button", { class: "btn zap", onclick: abrir }, icone(navigator.share && celular() ? "compartilhar" : "whatsapp"), navigator.share && celular() ? "Compartilhar" : "Abrir no WhatsApp"),
      ],
      foco: "footer .btn.zap",
    });
  }

  /* --------------------------------------------------- disponibilidade */

  const CHAVE_PESSOA = "escala-louvor:eu";

  /** Período em que a equipe responde a disponibilidade: o da escala mais nova (padrão: as próximas duas semanas). */
  function pedidoAtual() {
    const p = E.periodoDeDisponibilidade(state, hoje());
    if (p) return p;
    const inicio = proximoDomingo();
    return { inicio, fim: E.somarDias(inicio, 13) };
  }

  const horaCurta = (hora) => String(hora || "").replace(/^0/, "").replace(":00", "h").replace(":", "h");

  /** Dias de culto do período que ainda não passaram (os que dá para marcar). */
  const diasParaMarcar = (periodo) => E.diasDeCulto(state, periodo.inicio, periodo.fim).filter((d) => d.data >= hoje());

  /**
   * Marcas com que a pessoa começa: as da resposta deste período ou, se ainda não respondeu, o que ela
   * já marcou antes para esses mesmos dias (num pedido anterior que os cobria).
   */
  function marcasIniciais(pessoaId, periodo, existente) {
    if (existente) return { marcas: marcasDe(existente, periodo), trazidas: false };
    const marcas = new Map();
    for (const d of diasParaMarcar(periodo)) {
      for (const vaga of d.vagas) {
        const v = E.disponivelEm(state, pessoaId, d.data, vaga.turno);
        if (v) marcas.set(vaga.chave, v);
      }
    }
    return { marcas, trazidas: marcas.size > 0 };
  }

  /** Marcas de uma resposta: dia → "sim" (posso) ou "nao" (não posso); dia sem marca = não respondeu. */
  function marcasDe(resposta, periodo) {
    const marcas = new Map();
    if (!resposta) return marcas;
    for (const d of E.diasDeCulto(state, periodo.inicio, periodo.fim)) {
      for (const vaga of d.vagas) {
        const v = E.estadoNoDia(resposta, d.data, vaga.turno);
        if (v) marcas.set(vaga.chave, v);
      }
    }
    return marcas;
  }

  const comMarca = (marcas, v) => [...marcas].filter(([, x]) => x === v).map(([d]) => d).sort();

  function resumoMarcas(marcas) {
    const sim = comMarca(marcas, "sim").length;
    const nao = comMarca(marcas, "nao").length;
    if (!sim && !nao) return "nenhum culto marcado";
    return [sim ? `${sim} posso` : "", nao ? `${nao} não posso` : ""].filter(Boolean).join(" · ");
  }

  const PROXIMA_MARCA = { undefined: "sim", sim: "nao", nao: undefined };
  const TEXTO_MARCA = { sim: "posso", nao: "não posso", undefined: "sem marcar" };

  /** Legenda das cores do calendário de disponibilidade. */
  function legendaMarcas() {
    const amostra = (estilo, texto) => h("span", { class: "linha-icone em-linha" }, h("i", { style: `width:12px;height:12px;border-radius:4px;display:inline-block;${estilo}` }), texto);
    return h("p", { class: "small muted", style: "display:flex;gap:var(--e-35);flex-wrap:wrap" },
      amostra("background:var(--ok)", "Posso"),
      amostra("background:var(--erro-suave);border:1.5px solid var(--erro)", "Não posso"),
      amostra("border:1.5px solid var(--azul-linha)", "Sem marcar"));
  }

  /** Calendário do mês: os dias com culto são botões; cada toque passa por posso → não posso → sem marcar. */
  function calendario(periodo, marcas, aoMudar) {
    const dias = diasParaMarcar(periodo);
    const caixa = h("div", { class: "calendario" });
    const desenhar = () => {
      const meses = [];
      const d = E.parseData(periodo.inicio);
      d.setDate(1);
      const ultimo = E.parseData(periodo.fim);
      while (d <= ultimo) {
        meses.push([d.getFullYear(), d.getMonth()]);
        d.setMonth(d.getMonth() + 1);
      }
      caixa.replaceChildren(...meses.map(([ano, mes]) => {
        const celulas = [];
        const primeiro = new Date(ano, mes, 1, 12).getDay();
        const total = new Date(ano, mes + 1, 0, 12).getDate();
        for (let i = 0; i < primeiro; i++) celulas.push(h("span", { "aria-hidden": "true" }));
        for (let n = 1; n <= total; n++) {
          const iso = E.isoData(new Date(ano, mes, n, 12));
          const dc = dias.find((x) => x.data === iso);
          if (!dc) {
            celulas.push(h("span", { class: "dia-fora", "aria-hidden": "true" }, String(n)));
            continue;
          }
          // Dia com culto de manhã e de noite: dois botões, um por turno.
          const botoes = dc.vagas.map((vaga, i) => {
            const marca = marcas.get(vaga.chave);
            const turno = vaga.turno ? ` (${vaga.turno === "manha" ? "manhã" : "noite"})` : "";
            return h("button", {
              type: "button", class: vaga.turno ? "dia-culto meio" : "dia-culto", "data-estado": marca || "",
              "aria-label": `${E.formatarData(iso, "longa")}${turno}, ${vaga.cultos.map((c) => `${c.nome} às ${c.hora}`).join(" e ")}: ${TEXTO_MARCA[marca]}. Toque para mudar.`,
              onclick: () => {
                const proxima = PROXIMA_MARCA[marca];
                if (proxima) marcas.set(vaga.chave, proxima);
                else marcas.delete(vaga.chave);
                desenhar();
                const botao = caixa.querySelector(`[data-dia="${vaga.chave}"]`);
                if (botao) botao.focus();
                if (aoMudar) aoMudar();
              },
              "data-dia": vaga.chave,
            }, vaga.turno ? null : h("b", {}, String(n)), h("small", {}, vaga.cultos.map((c) => horaCurta(c.hora)).join(" ")), marca === "sim" ? icone("ok") : marca === "nao" ? icone("fechar") : null);
          });
          celulas.push(botoes.length > 1 ? h("div", { class: "dia-turnos", role: "group", "aria-label": E.formatarData(iso, "longa") }, h("b", { "aria-hidden": "true" }, String(n)), ...botoes) : botoes[0]);
        }
        return h("div", { class: "mes" },
          h("h3", {}, `${E.MESES[mes][0].toUpperCase()}${E.MESES[mes].slice(1)} de ${ano}`),
          h("div", { class: "semana", "aria-hidden": "true" }, ["D", "S", "T", "Q", "Q", "S", "S"].map((x) => h("span", {}, x))),
          h("div", { class: "grade-dias" }, celulas));
      }));
    };
    desenhar();
    const marcarTodos = (v) => { dias.forEach((d) => d.vagas.forEach((x) => marcas.set(x.chave, v))); desenhar(); if (aoMudar) aoMudar(); };
    const limpar = () => { marcas.clear(); desenhar(); if (aoMudar) aoMudar(); };
    const botoes = (quem) => h("div", { class: "acoes" },
      h("button", { class: "btn tonal", onclick: () => marcarTodos("sim") }, icone("ok"), `${quem} em todos`),
      h("button", { class: "btn tonal", onclick: () => marcarTodos("nao") }, icone("fechar"), `Não ${quem.toLowerCase()} em nenhum`),
      h("button", { class: "btn texto", onclick: limpar }, "Limpar"));
    return { el: caixa, dias, redesenhar: desenhar, botoes };
  }

  /** Resposta pronta para guardar a partir das marcas (dias = posso, nao = não posso). */
  function montarResposta(pessoaId, periodo, marcas, obs) {
    return {
      id: E.idResposta(pessoaId, periodo.inicio), pessoaId, inicio: periodo.inicio, fim: periodo.fim,
      dias: comMarca(marcas, "sim"), nao: comMarca(marcas, "nao"), obs: String(obs || "").trim(), em: new Date().toISOString(),
    };
  }

  function guardarResposta(r) {
    state.respostas = (state.respostas || []).filter((x) => x.id !== r.id).concat(r);
    ui.ajuste = ajustarEscalas();
  }

  /**
   * Leva as respostas de disponibilidade para as escalas em aberto: sai quem não pode e as vagas vazias
   * recebem quem marcou "posso". O sorteio usa a semente da escala, para dar o mesmo resultado em
   * qualquer aparelho. Devolve o resumo para o aviso ("" quando nada mudou).
   */
  function ajustarEscalas() {
    const linhas = [];
    for (const esc of state.escalas) {
      const rand = E.criarAleatorio((Number(esc.seed) || 1) + (state.respostas || []).length);
      for (const m of E.ajustarEscalaComRespostas(state, esc, hoje(), rand)) {
        const c = esc.cultos[m.ci];
        const nome = (id) => (porId(state.pessoas, id) || { nome: "?" }).nome;
        const onde = `${E.formatarData(c.data, "dia")} (${E.nomeFuncao(state, m.funcao).toLowerCase()})`;
        linhas.push(m.saiu && m.entrou ? `${nome(m.entrou)} entrou no lugar de ${nome(m.saiu)} em ${onde}` : m.entrou ? `${nome(m.entrou)} entrou em ${onde}` : `${nome(m.saiu)} saiu de ${onde}`);
      }
    }
    if (!linhas.length) return "";
    return `Escala ajustada com a disponibilidade: ${linhas.slice(0, 3).join("; ")}${linhas.length > 3 ? ` e mais ${linhas.length - 3} ${linhas.length - 3 === 1 ? "mudança" : "mudanças"}` : ""}.`;
  }

  /** Mostra o aviso do último ajuste, se houve. */
  function avisarAjuste(texto) {
    const aj = ui.ajuste;
    ui.ajuste = "";
    if (aj || texto) avisar([texto, aj].filter(Boolean).join(" "));
  }

  /** Tela de quem responde a disponibilidade (a equipe, pelo link compartilhado). */
  function telaDisponibilidade() {
    const periodo = pedidoAtual();
    let pessoaId = ui.respostaPessoa;
    if (!pessoaId) { try { pessoaId = localStorage.getItem(CHAVE_PESSOA); } catch (e) { /* sem armazenamento */ } }
    const pessoa = porId(state.pessoas, pessoaId);
    const voltar = ui.coordena && !ui.comoIntegrante ? h("button", { class: "btn texto", onclick: () => irPara("agenda") }, "Voltar ao app")
      : modoIntegrante() ? null
      : servidor && servidor.user.entrar ? h("button", { class: "btn texto", onclick: entrarLideranca }, "Sou da liderança") : null;
    if (!pessoa) {
      const ativas = state.pessoas.filter((p) => p.ativo !== false).sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
      return h("div", { class: "tela" },
        h("div", { class: "cabecalho" }, h("div", {}, h("h1", {}, "Sua disponibilidade"), h("p", { class: "muted" }, `Cultos de ${E.formatarPeriodo(periodo.inicio, periodo.fim)}`)), voltar),
        h("section", { class: "cartao secao" },
          h("h2", { class: "texto-lg" }, "Quem é você?"),
          h("div", { class: "nomes" }, ativas.map((p) => h("button", { class: "btn", "aria-label": p.nome, onclick: () => {
            ui.respostaPessoa = p.id;
            ui.resposta = null;
            try { localStorage.setItem(CHAVE_PESSOA, p.id); } catch (e) { /* sem armazenamento */ }
            render();
          } }, avatarComFuncao(p), p.nome)))));
    }
    const id = E.idResposta(pessoa.id, periodo.inicio);
    const existente = (state.respostas || []).find((r) => r.id === id);
    if (!ui.resposta || ui.resposta.id !== id) ui.resposta = { id, ...marcasIniciais(pessoa.id, periodo, existente), obs: existente ? existente.obs || "" : "" };
    const rascunho = ui.resposta;
    const contagem = h("span", {});
    if (!ui.dispModo) { try { ui.dispModo = localStorage.getItem("escala-louvor:modo-disp") || "lista"; } catch (e) { ui.dispModo = "lista"; } }
    const cal = (ui.dispModo === "calendario" ? calendario : listaDias)(periodo, rascunho.marcas, () => atualizar());
    const trocarModo = (m) => { ui.dispModo = m; try { localStorage.setItem("escala-louvor:modo-disp", m); } catch (e) { /* */ } render(); };
    const atualizar = () => {
      const faltam = cal.dias.flatMap((d) => d.vagas).filter((x) => !rascunho.marcas.has(x.chave)).length;
      contagem.textContent = rascunho.marcas.size ? `Enviar · ${resumoMarcas(rascunho.marcas)}` : "Enviar";
      aviso.textContent = faltam && rascunho.marcas.size ? `${faltam} ${faltam === 1 ? "culto ficou" : "cultos ficaram"} sem marcar.` : "";
    };
    const aviso = h("p", { class: "small muted", "aria-live": "polite" });
    atualizar();
    return h("div", { class: "tela" },
      h("div", { class: "cabecalho" },
        h("div", {}, h("h1", {}, `Olá, ${pessoa.nome}`), h("p", { class: "muted" }, `Cultos de ${E.formatarPeriodo(periodo.inicio, periodo.fim)}`)),
        h("div", { class: "acoes" }, h("button", { class: "btn texto", onclick: () => { ui.respostaPessoa = null; ui.resposta = null; try { localStorage.removeItem(CHAVE_PESSOA); } catch (e) { /* */ } render(); } }, "Não sou eu"), voltar)),
      existente ? h("p", { class: "selo ok a-esquerda selo-grande" }, `Você respondeu em ${E.formatarData(existente.em.slice(0, 10), "curta")}. Pode mudar e enviar de novo.`)
        : rascunho.trazidas ? h("p", { class: "selo neutro a-esquerda selo-grande selo-texto" }, "Já trouxemos o que você marcou antes para alguns destes dias. Confira e envie.") : null,
      modoIntegrante() ? null : ondeServe(pessoa),
      h("section", { class: "cartao secao" },
        h("div", { class: "segmentado pilha", role: "group", "aria-label": "Ver como" },
          h("button", { "aria-pressed": String(ui.dispModo !== "calendario"), onclick: () => trocarModo("lista") }, icone("lista"), "Lista"),
          h("button", { "aria-pressed": String(ui.dispModo === "calendario"), onclick: () => trocarModo("calendario") }, icone("calendario"), "Calendário")),
        ui.dispModo === "calendario"
          ? [h("p", {}, "Toque uma vez no dia em que você ", h("b", {}, "pode"), " servir (fica verde). Toque de novo para dizer que ", h("b", {}, "não pode"), " (fica vermelho). Um terceiro toque desmarca. No domingo, a manhã e a noite se marcam separadas."), legendaMarcas()]
          : h("p", {}, "Em cada culto, toque em ", h("b", {}, "Posso"), " ou ", h("b", {}, "Não posso"), ". Tocar de novo desmarca."),
        cal.el,
        cal.botoes("Posso"),
        aviso,
        h("label", { class: "campo" }, "Recado para o coordenador (opcional)", h("textarea", { id: "disp-obs", rows: 2, value: rascunho.obs, placeholder: "Ex.: no dia 01/11 só posso à noite", oninput: (e) => { rascunho.obs = e.target.value; } }))),
      h("div", { class: "barra-envio" }, h("button", { class: "btn primario largo", onclick: () => enviarResposta(pessoa, periodo, rascunho) }, icone("enviar"), contagem)));
  }

  /** Disponibilidade em lista: um dia por linha e, em cada culto, Posso / Não posso (mesma interface do calendário). */
  function listaDias(periodo, marcas, aoMudar) {
    const dias = diasParaMarcar(periodo);
    const caixa = h("div", { class: "lista-disp" });
    const desenhar = () => {
      caixa.replaceChildren(...dias.map((d) => {
        const dt = E.parseData(d.data);
        return h("div", { class: "disp-dia" },
          h("div", { class: "disp-data", "aria-hidden": "true" }, h("small", {}, E.DIAS_CURTOS[dt.getDay()]), h("b", {}, String(dt.getDate())), h("small", {}, E.MESES[dt.getMonth()].slice(0, 3))),
          h("div", { class: "disp-turnos" }, d.vagas.map((vaga) => {
            const marca = marcas.get(vaga.chave);
            const nome = vaga.turno ? (vaga.turno === "manha" ? "Manhã" : "Noite") : vaga.cultos.map((c) => c.nome).join(" e ");
            const rotulo = `${E.formatarData(d.data, "longa")}, ${vaga.turno ? `${nome.toLowerCase()}, ` : ""}${vaga.cultos.map((c) => `${c.nome} às ${c.hora}`).join(" e ")}`;
            const marcar = (v) => { if (marca === v) marcas.delete(vaga.chave); else marcas.set(vaga.chave, v); desenhar(); const b = caixa.querySelector(`[data-vaga="${vaga.chave}"][data-v="${v}"]`); if (b) b.focus(); if (aoMudar) aoMudar(); };
            return h("div", { class: "disp-turno" },
              h("span", { class: "disp-nome" }, h("b", {}, nome), h("small", {}, vaga.cultos.map((c) => horaCurta(c.hora)).join(" e "))),
              h("div", { class: "tri", role: "group", "aria-label": rotulo },
                h("button", { type: "button", class: "sim", "data-vaga": vaga.chave, "data-v": "sim", "aria-pressed": String(marca === "sim"), onclick: () => marcar("sim") }, marca === "sim" ? icone("ok") : null, "Posso"),
                h("button", { type: "button", class: "nao", "data-vaga": vaga.chave, "data-v": "nao", "aria-pressed": String(marca === "nao"), onclick: () => marcar("nao") }, "Não posso")));
          })));
      }));
    };
    desenhar();
    const marcarTodos = (v) => { dias.forEach((d) => d.vagas.forEach((x) => marcas.set(x.chave, v))); desenhar(); if (aoMudar) aoMudar(); };
    const limpar = () => { marcas.clear(); desenhar(); if (aoMudar) aoMudar(); };
    const botoes = (quem) => h("div", { class: "acoes" },
      h("button", { class: "btn tonal", onclick: () => marcarTodos("sim") }, icone("ok"), `${quem} em todos`),
      h("button", { class: "btn texto", onclick: limpar }, "Limpar"));
    return { el: caixa, dias, redesenhar: desenhar, botoes };
  }

  /** Quem está usando o aparelho (escolhido em "Quem é você?"). */
  function pessoaDoAparelho() {
    let id = ui.respostaPessoa;
    if (!id) { try { id = localStorage.getItem(CHAVE_PESSOA); } catch (e) { /* sem armazenamento */ } }
    return porId(state.pessoas, id);
  }

  function escolherQuemSou(titulo) {
    const ativas = state.pessoas.filter((p) => p.ativo !== false).sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
    return h("div", { class: "tela" },
      h("div", { class: "cabecalho" }, h("div", {}, h("h1", {}, titulo || "Escala do Louvor"), h("p", { class: "muted" }, "Toque no seu nome. O aparelho lembra da próxima vez."))),
      h("section", { class: "cartao secao" },
        h("h2", { class: "texto-lg" }, "Quem é você?"),
        h("div", { class: "nomes" }, ativas.map((p) => h("button", { class: "btn", "aria-label": p.nome, onclick: () => {
          ui.respostaPessoa = p.id;
          ui.resposta = null;
          try { localStorage.setItem(CHAVE_PESSOA, p.id); } catch (e) { /* sem armazenamento */ }
          render();
        } }, avatarComFuncao(p), p.nome)))));
  }

  /** Quanto falta marcar da disponibilidade em aberto (null se não há o que marcar). */
  function pendenciaDisponibilidade(pessoa) {
    const periodo = pedidoAtual();
    const vagas = diasParaMarcar(periodo).flatMap((d) => d.vagas);
    if (!vagas.length) return null;
    const r = (state.respostas || []).find((x) => x.id === E.idResposta(pessoa.id, periodo.inicio));
    const faltam = vagas.filter((v) => !E.estadoNoDia(r, v.data, v.turno)).length;
    return { periodo, faltam, total: vagas.length, respondeu: !!r };
  }

  /** Início do integrante: o próximo culto em que serve, o que falta marcar e os próximos compromissos. */
  function telaMeu() {
    const eu = pessoaDoAparelho();
    if (!eu) return escolherQuemSou("Olá!");
    const meus = cultosDaPessoa(eu.id);
    const prox = meus[0];
    const pend = pendenciaDisponibilidade(eu);
    const primeiro = eu.nome.split(" ")[0];
    let hero;
    if (prox) {
      const fonte = E.liderDe(prox.escala, prox.culto) || prox.culto;
      const com = [...new Set((fonte.equipe || []).map((v) => v.pessoaId).filter((id) => id && id !== eu.id))].map((id) => (porId(state.pessoas, id) || {}).nome).filter(Boolean).map((n) => n.split(" ")[0]);
      hero = h("section", { class: "hero-culto" },
        h("span", { class: "hero-arco", "aria-hidden": "true" }),
        h("span", { class: "hero-quando" }, `Você serve ${quandoFalta(prox.culto.data).replace(/^./, (c) => c.toLowerCase())}`),
        h("h2", {}, `${E.formatarData(prox.culto.data, "dia")}${prox.culto.hora ? ` · ${prox.culto.hora}` : ""}`),
        h("span", { class: "hero-funcao" }, h("i", { "aria-hidden": "true" }, icone("microfone")), `${prox.funcoes.join(" e ")} · ${prox.culto.nome}`),
        com.length ? h("span", { class: "hero-quando" }, `Com ${com.slice(0, 5).join(", ")}${com.length > 5 ? ` e mais ${com.length - 5}` : ""}`) : null,
        h("div", { class: "hero-acoes" },
          h("button", { class: "btn ouro", onclick: () => verCultoLeitura(prox.escala, prox.culto) }, "Ver músicas e equipe"),
          h("button", { class: "btn hero-sec", onclick: () => modoEnsaio(prox.escala, prox.culto, 0) }, icone("livro"), "Ensaio")));
    } else {
      hero = h("section", { class: "hero-culto" },
        h("span", { class: "hero-arco", "aria-hidden": "true" }),
        h("span", { class: "hero-quando" }, "Próximo culto"),
        h("h2", {}, "Você ainda não está em nenhuma escala publicada"),
        h("span", { class: "hero-quando" }, "Quando a liderança publicar, aparece aqui onde você vai servir."));
    }
    return h("div", { class: "tela tela-integrante" },
      h("div", {}, h("p", { class: "muted" }, E.formatarData(hoje(), "longa")), h("h1", {}, `Olá, ${primeiro}`)),
      hero,
      pend && pend.faltam ? h("div", { class: "faixa alerta", role: "note" }, icone("alerta"),
        h("span", {}, h("b", {}, pend.respondeu ? `Faltam ${pend.faltam} ${pend.faltam === 1 ? "culto" : "cultos"} na sua disponibilidade.` : `Falta sua disponibilidade de ${E.formatarPeriodo(pend.periodo.inicio, pend.periodo.fim)}.`), h("br"), "Leva menos de um minuto.")) : null,
      pend && pend.faltam ? h("button", { class: "btn primario largo", onclick: () => irPara("disponibilidade") }, icone("certo"), "Marcar disponibilidade") : null,
      meus.length > 1 ? h("section", {}, h("h2", { class: "rotulo" }, "Seus próximos"),
        h("ul", { class: "lista cartao" }, meus.slice(1, 7).map((x) => h("li", {}, linhaCulto(x.escala, x.culto, x.funcoes.join(" e ")))))) : null);
  }

  /** Linha de culto (data grande, nome, hora e detalhe), que abre o culto em leitura. */
  function linhaCulto(escala, culto, detalhe, voce) {
    const dt = E.parseData(culto.data);
    return h("button", { class: "linha linha-culto", onclick: () => verCultoLeitura(escala, culto) },
      h("span", { class: "disp-data", "aria-hidden": "true" }, h("small", {}, E.DIAS_CURTOS[dt.getDay()]), h("b", {}, String(dt.getDate()))),
      h("span", { class: "encolhe" }, h("span", { class: "titulo" }, culto.nome), h("br"), h("span", { class: "sub" }, [culto.hora, detalhe].filter(Boolean).join(" · "))),
      voce ? h("span", { class: "selo solene" }, "Você") : icone("dir"));
  }

  /** Escala para o integrante: os cultos publicados de hoje em diante, só leitura, com "Você" onde serve. */
  function telaServir() {
    const eu = pessoaDoAparelho();
    const meus = ui.servirSoMeus && eu;
    const itens = [];
    for (const e of state.escalas) {
      if (!publicada(e)) continue;
      for (const c of e.cultos) {
        if (c.data < hoje()) continue;
        const voce = !!eu && (c.equipe || []).some((v) => v.pessoaId === eu.id);
        if (meus && !voce) continue;
        itens.push({ e, c, voce });
      }
    }
    itens.sort((a, b) => `${a.c.data}${a.c.hora || ""}`.localeCompare(`${b.c.data}${b.c.hora || ""}`));
    const meses = [];
    for (const x of itens) {
      const chave = x.c.data.slice(0, 7);
      let m = meses.find((y) => y.chave === chave);
      if (!m) meses.push((m = { chave, itens: [] }));
      m.itens.push(x);
    }
    return h("div", { class: "tela tela-integrante" },
      h("div", {}, h("h1", {}, "Escala"), h("p", { class: "muted" }, "Toque num culto para ver a equipe e as músicas.")),
      eu ? h("div", { class: "segmentado pilha", role: "group", "aria-label": "Mostrar" },
        h("button", { "aria-pressed": String(!ui.servirSoMeus), onclick: () => { ui.servirSoMeus = false; render(); } }, "Todos os cultos"),
        h("button", { "aria-pressed": String(!!ui.servirSoMeus), onclick: () => { ui.servirSoMeus = true; render(); } }, "Só os meus")) : null,
      itens.length ? meses.map((m) => {
        const dt = E.parseData(`${m.chave}-01`);
        return h("section", {}, h("h2", { class: "rotulo" }, `${E.MESES[dt.getMonth()]} de ${dt.getFullYear()}`),
          h("ul", { class: "lista cartao" }, m.itens.map((x) => h("li", {}, linhaCulto(x.e, x.c, null, x.voce)))));
      }) : h("div", { class: "estado-vazio" }, h("span", { class: "estado-vazio-icone" }, icone("escala")), h("p", {}, meus ? "Você não está em nenhum culto publicado." : "Nenhuma escala publicada ainda.")));
  }

  /** Mais: o que é raro fica aqui (perfil, tema, instalar, entrar ou voltar à liderança). */
  function telaMais() {
    const eu = pessoaDoAparelho();
    const linha = (titulo, sub, onclick, ic) => h("li", {}, h("button", { class: "linha", onclick },
      h("span", { class: "icone-linha", "aria-hidden": "true" }, icone(ic)), h("span", {}, h("span", { class: "titulo" }, titulo), h("br"), h("span", { class: "sub" }, sub)), icone("dir")));
    const tema = temaSalvo();
    const opcaoTema = (id, nome, ic) => h("button", { "aria-pressed": String(tema === id), onclick: () => { try { localStorage.setItem(CHAVE_TEMA, id); } catch (e) { /* */ } aplicarTema(id); render(); } }, icone(ic), nome);
    return h("div", { class: "tela tela-integrante" },
      h("h1", {}, "Mais"),
      h("ul", { class: "lista cartao" },
        eu && modoIntegrante() ? linha(eu.nome, "Não é você? Toque para trocar", () => { ui.respostaPessoa = null; ui.resposta = null; try { localStorage.removeItem(CHAVE_PESSOA); } catch (e) { /* */ } irPara("meu"); }, "pessoa") : null,
        linha("Lista de louvores", "Os louvores cantados nos últimos 30 dias", () => irPara("louvores"), "lista"),
        ui.instalar ? linha("Instalar no celular", "Abre como aplicativo, sem o navegador", async () => { ui.instalar.prompt(); ui.instalar = null; }, "instalar") : null,
        ui.coordena && !ui.comoIntegrante ? [
          linha("Equipe", `${state.pessoas.filter((p) => p.ativo !== false).length} pessoas · funções e datas fora`, () => irPara("equipe"), "pessoas"),
          linha("Minha disponibilidade", "Marcar os dias em que posso servir", () => irPara("disponibilidade"), "certo"),
          linha("Ver como integrante", "O app do jeito que a equipe vê", () => { ui.comoIntegrante = true; irPara("meu"); }, "pessoa"),
          linha("Histórico", "Quem serviu e o que foi cantado", () => irPara("historico"), "relogio"),
          linha("Ajustes", "Cultos da semana, regras, lixeira e cópias de segurança", () => irPara("ajustes"), "ajustes"),
          servidor && servidor.user.sair ? linha("Sair da liderança", "Este aparelho deixa de editar", sairLideranca, "seta") : null]
        : ui.coordena
          ? linha("Voltar à liderança", "Sair da visão de integrante", () => { ui.comoIntegrante = false; irPara("inicio"); }, "ajustes")
          : servidor && servidor.user.entrar ? linha("Entrar como liderança", "Para quem organiza a escala (com PIN)", entrarLideranca, "ajustes") : null),
      h("section", {}, h("h2", { class: "rotulo" }, "Aparência"),
        h("div", { class: "segmentado pilha", role: "group", "aria-label": "Tema" }, opcaoTema("auto", "Automático", "auto"), opcaoTema("light", "Claro", "sol"), opcaoTema("dark", "Escuro", "lua"))));
  }

  /** Histórico: quantas vezes cada pessoa serviu e o que foi cantado em cada culto que já passou. */
  function telaHistorico() {
    const dias = Number(ui.histDias) || 90;
    const desde = E.somarDias(hoje(), -dias);
    const cultos = [];
    for (const e of state.escalas) for (const c of e.cultos) {
      if (c.data >= hoje() || c.data < desde || E.liderMusical(e, c)) continue;
      cultos.push(Object.assign({}, c, { soMusicas: !!E.liderDe(e, c) }));
    }
    cultos.sort((a, b) => `${b.data}${b.hora || ""}`.localeCompare(`${a.data}${a.hora || ""}`));
    const vezes = {};
    for (const c of cultos) if (!c.soMusicas) for (const id of new Set((c.equipe || []).map((v) => v.pessoaId).filter(Boolean))) vezes[id] = (vezes[id] || 0) + 1;
    const ranking = state.pessoas.filter((p) => p.ativo !== false).map((p) => ({ p, n: vezes[p.id] || 0 })).sort((a, b) => b.n - a.n || a.p.nome.localeCompare(b.p.nome, "pt-BR"));
    const max = Math.max(1, ...ranking.map((x) => x.n));
    const periodo = (n, t) => h("button", { "aria-pressed": String(dias === n), onclick: () => { ui.histDias = n; render(); } }, t);
    return h("div", { class: "tela" },
      h("div", { class: "cabecalho" }, h("div", {}, h("h1", {}, "Histórico"), h("p", { class: "muted" }, "Quem serviu e o que foi cantado nos cultos que já passaram.")),
        h("div", { class: "acoes" }, h("button", { class: "btn", onclick: baixarMusicasPDF }, icone("baixar"), "Músicas tocadas (PDF)"))),
      h("div", { class: "segmentado", role: "group", "aria-label": "Período" }, periodo(30, "30 dias"), periodo(90, "90 dias"), periodo(365, "1 ano")),
      h("section", { class: "cartao" },
        h("div", { class: "cartao-cab" }, h("h2", {}, icone("pessoas"), "Quantas vezes cada um serviu")),
        h("ul", { class: "lista recuo-topo-2" }, ranking.map(({ p, n }) => h("li", {}, h("div", { class: "linha" }, avatar(p),
          h("span", { class: "encolhe pilha" }, h("span", { class: "titulo" }, p.nome),
            h("span", { class: "barra-hist", "aria-hidden": "true" }, h("i", { style: `width:${Math.round((n / max) * 100)}%` }))),
          h("b", { class: "num" }, n ? `${n}×` : "—")))))),
      h("section", { class: "cartao" },
        h("div", { class: "cartao-cab" }, h("h2", {}, icone("musica"), `Cultos (${cultos.length})`)),
        cultos.length ? h("ul", { class: "lista recuo-topo-2" }, cultos.map((c) => {
          const nomes = [...new Set((c.equipe || []).map((v) => (porId(state.pessoas, v.pessoaId) || {}).nome).filter(Boolean))];
          const mus = (c.musicas || []).map((v) => porId(state.musicas, v.id)).filter(Boolean).map((m) => E.rotuloMusica(m));
          return h("li", {}, h("div", { class: "linha" }, h("span", { class: "disp-data" }, h("small", {}, E.DIAS_CURTOS[E.parseData(c.data).getDay()]), h("b", {}, String(E.parseData(c.data).getDate())), h("small", {}, E.MESES[E.parseData(c.data).getMonth()].slice(0, 3))),
            h("span", { class: "encolhe pilha" }, h("span", { class: "titulo" }, `${c.nome}${c.hora ? ` · ${c.hora}` : ""}`),
              h("span", { class: "sub" }, nomes.join(", ") || "Sem equipe registrada"),
              mus.length ? h("span", { class: "sub" }, icone("musica"), " ", mus.join(" · ")) : null)));
        })) : h("div", { class: "secao" }, h("p", { class: "muted" }, "Nenhum culto nesse período."))));
  }

  /** Escolhe o período e gera o relatório das músicas tocadas, para salvar em PDF (pela impressão). */
  function baixarMusicasPDF() {
    const f = { periodo: "3m", inicio: E.somarDias(hoje(), -90), fim: hoje(), ordem: "vezes" };
    const PERIODOS = [["3m", "Últimos 3 meses", 91], ["6m", "Últimos 6 meses", 182], ["1a", "Último ano", 365], ["outro", "Escolher datas", 0]];
    const corpo = h("div", { class: "pilha pilha-4" });
    const desenhar = () => {
      const r = E.musicasTocadas(state, f.inicio, f.fim, hoje());
      corpo.replaceChildren(
        h("div", { class: "campo" }, "Período",
          h("div", { class: "segmentado pilha", role: "group", "aria-label": "Período" }, PERIODOS.map(([id, nome, dias]) => h("button", {
            "aria-pressed": String(f.periodo === id),
            onclick: () => { f.periodo = id; if (dias) { f.inicio = E.somarDias(hoje(), -dias); f.fim = hoje(); } desenhar(); },
          }, nome)))),
        f.periodo === "outro" ? h("div", { class: "duas-colunas", style: "display:grid;grid-template-columns:1fr 1fr;gap:var(--e-3)" },
          h("label", { class: "campo" }, "De", h("input", { type: "date", value: f.inicio, max: hoje(), onchange: (e) => { f.inicio = e.target.value || f.inicio; desenhar(); } })),
          h("label", { class: "campo" }, "Até", h("input", { type: "date", value: f.fim, max: hoje(), onchange: (e) => { f.fim = e.target.value || f.fim; desenhar(); } }))) : null,
        h("div", { class: "campo" }, "Ordem",
          h("div", { class: "segmentado pilha", role: "group", "aria-label": "Ordem" },
            h("button", { "aria-pressed": String(f.ordem === "vezes"), onclick: () => { f.ordem = "vezes"; desenhar(); } }, "Mais tocadas"),
            h("button", { "aria-pressed": String(f.ordem === "cultos"), onclick: () => { f.ordem = "cultos"; desenhar(); } }, "Por culto"))),
        h("p", { class: r.musicas.length ? "faixa info" : "faixa alerta" }, icone(r.musicas.length ? "info" : "alerta"),
          r.musicas.length ? `${E.formatarPeriodo(r.inicio, r.fim)}: ${r.musicas.length} ${r.musicas.length === 1 ? "música" : "músicas"} em ${r.cultos.length} ${r.cultos.length === 1 ? "culto" : "cultos"}.` : "Nenhuma música registrada nesse período."),
        h("p", { class: "small muted" }, "No próximo passo, escolha \"Salvar como PDF\" (no celular, em Compartilhar ou Imprimir)."));
    };
    desenhar();
    painel({
      titulo: "Músicas tocadas em PDF",
      sub: "Relatório das músicas cantadas nos cultos que já aconteceram.",
      corpo,
      rodape: (fechar) => [h("button", { class: "btn primario", onclick: () => {
        const r = E.musicasTocadas(state, f.inicio, f.fim, hoje());
        if (!r.musicas.length) return avisar("Nenhuma música registrada nesse período.");
        fechar(true);
        imprimirRelatorio(relatorioMusicas(r, f.ordem), `Músicas tocadas ${r.inicio} a ${r.fim}`);
      } }, icone("baixar"), "Gerar PDF")],
      foco: ".segmentado button",
    });
  }

  /** O relatório em si: cabeçalho, números e a tabela (ou os cultos, um a um). */
  function relatorioMusicas(r, ordem) {
    const igreja = (state.igreja && state.igreja.nome) || "";
    const data = (d) => { const [a, m, dia] = d.split("-"); return `${dia}/${m}/${a}`; };
    const tipo = (m) => (m.tipo === "hino" ? "Salmos e Hinos" : "Louvor");
    const nome = (m) => (m.tipo === "hino" && m.numero ? `${m.numero} · ${m.titulo || ""}` : m.titulo || "");
    const hinos = r.musicas.filter((x) => x.musica.tipo === "hino").length;
    return h("article", { class: "relatorio" },
      h("header", {},
        h("p", { class: "rel-igreja" }, `${igreja ? `${igreja} · ` : ""}Ministério de louvor`),
        h("h1", {}, "Músicas tocadas"),
        h("p", {}, `De ${data(r.inicio)} a ${data(r.fim)} · gerado em ${data(hoje())}`)),
      h("div", { class: "rel-numeros" },
        h("div", {}, h("b", {}, String(r.cultos.length)), h("span", {}, "cultos")),
        h("div", {}, h("b", {}, String(r.musicas.length)), h("span", {}, "músicas diferentes")),
        h("div", {}, h("b", {}, String(hinos)), h("span", {}, "Salmos e Hinos")),
        h("div", {}, h("b", {}, String(r.musicas.length - hinos)), h("span", {}, "louvores"))),
      ordem === "cultos"
        ? h("table", {}, h("thead", {}, h("tr", {}, h("th", {}, "Data"), h("th", {}, "Culto"), h("th", {}, "Músicas"))),
          h("tbody", {}, r.cultos.map((c) => h("tr", {}, h("td", { class: "rel-nowrap" }, `${data(c.data)}${c.hora ? ` ${c.hora}` : ""}`), h("td", {}, c.nome),
            h("td", {}, c.musicas.map((id) => { const m = porId(state.musicas, id); return m ? (m.tipo === "hino" && m.numero ? `SH ${m.numero} ${m.titulo || ""}` : m.titulo) : ""; }).join("; "))))))
        : h("table", {}, h("thead", {}, h("tr", {}, h("th", {}, "#"), h("th", {}, "Música"), h("th", {}, "Tipo"), h("th", { class: "rel-num" }, "Vezes"), h("th", {}, "Datas"))),
          h("tbody", {}, r.musicas.map((x, i) => h("tr", {}, h("td", { class: "rel-num" }, String(i + 1)), h("td", {}, nome(x.musica)), h("td", { class: "rel-nowrap" }, tipo(x.musica)),
            h("td", { class: "rel-num" }, String(x.vezes)), h("td", {}, x.cultos.map((c) => E.formatarData(c.data, "curta")).join(", ")))))));
  }

  /** Põe o relatório na área de impressão e abre a janela de imprimir (onde se escolhe "Salvar como PDF"). */
  function imprimirRelatorio(conteudo, titulo) {
    const area = document.getElementById("impressao");
    area.replaceChildren(conteudo);
    const tituloAntes = document.title;
    document.title = titulo; // vira o nome sugerido do arquivo PDF
    document.body.classList.add("imprimindo");
    const fim = () => { document.body.classList.remove("imprimindo"); area.replaceChildren(); document.title = tituloAntes; window.removeEventListener("afterprint", fim); };
    window.addEventListener("afterprint", fim);
    setTimeout(() => window.print(), 80);
  }

  /** Cultos das escalas publicadas, de hoje em diante, em que a pessoa serve. */
  function cultosDaPessoa(pessoaId) {
    const lista = [];
    for (const e of state.escalas) {
      if (!publicada(e)) continue;
      for (const c of e.cultos) {
        if (c.data < hoje()) continue;
        const funcoes = (c.equipe || []).filter((v) => v.pessoaId === pessoaId).map((v) => E.nomeFuncao(state, v.funcao));
        if (funcoes.length) lista.push({ escala: e, culto: c, funcoes: [...new Set(funcoes)] });
      }
    }
    return lista.sort((a, b) => `${a.culto.data}${a.culto.hora || ""}`.localeCompare(`${b.culto.data}${b.culto.hora || ""}`));
  }

  /** Para o integrante: onde vai servir (só escalas publicadas), sem nada para editar. */
  function ondeServe(pessoa) {
    const lista = cultosDaPessoa(pessoa.id);
    if (!lista.length) return null;
    return h("section", { class: "cartao secao" },
      h("h2", { class: "texto-lg" }, "Onde você serve"),
      h("ul", { class: "lista" }, lista.slice(0, 8).map((x) => h("li", {}, h("button", { class: "linha", onclick: () => verCultoLeitura(x.escala, x.culto) },
        h("span", { class: "encolhe" }, h("span", { class: "t" }, `${E.formatarData(x.culto.data, "dia")} · ${x.culto.hora || ""}`), h("br"),
          h("span", { class: "s small muted" }, `${x.culto.nome} · ${x.funcoes.join(" e ")}`)),
        icone("dir"))))));
  }

  /** Culto em modo leitura: equipe por função e músicas, com letra e vídeo quando houver. */
  function verCultoLeitura(escala, culto) {
    const fonte = E.liderDe(escala, culto) || culto; // a equipe
    const fm = E.liderMusical(escala, culto) || culto; // as músicas
    // uma linha por pessoa: nome em destaque, função embaixo; vagas vazias viram uma só linha "Vaga aberta"
    const eu = pessoaDoAparelho();
    const equipe = [];
    E.equipePorFuncao(fonte).forEach((g) => {
      const funcao = E.nomeFuncao(state, g.funcao);
      let vazias = 0;
      g.vagas.forEach((v) => {
        const p = porId(state.pessoas, v.pessoaId);
        if (!p) { vazias++; return; }
        equipe.push(h("li", {}, h("div", { class: "linha", "aria-current": eu && eu.id === p.id ? "true" : null }, avatar(p),
          h("span", { class: "encolhe pilha" }, h("span", { class: "titulo" }, p.nome, eu && eu.id === p.id ? " (você)" : ""), h("span", { class: "sub" }, funcao)))));
      });
      if (vazias) equipe.push(h("li", {}, h("div", { class: "linha vaga-aberta" }, h("span", { class: "avatar vazio", "aria-hidden": "true" }, "?"),
        h("span", { class: "encolhe pilha" }, h("span", { class: "titulo" }, vazias > 1 ? `${vazias} vagas abertas` : "Vaga aberta"), h("span", { class: "sub" }, funcao)))));
    });
    const musicas = (fm.musicas || []).map((m, k) => {
      const mu = porId(state.musicas, m.id);
      const momento = E.momentoDaMusica(fm, k);
      return h("li", {}, h("div", { class: "linha" }, h("span", { class: "avatar ordem", "aria-hidden": "true" }, String(k + 1)),
        h("span", { class: "encolhe pilha" }, h("span", { class: "titulo" }, mu ? E.rotuloMusica(mu) : "A definir"),
          momento && momento.nome ? h("span", { class: "sub" }, momento.nome) : null),
        mu && mu.link ? h("a", { class: "btn texto", href: mu.link, target: "_blank", rel: "noopener" }, icone("play"), "Ouvir") : null));
    });
    painel({
      titulo: culto.nome,
      sub: `${E.formatarData(culto.data, "longa")}${culto.hora ? ` · ${culto.hora}` : ""}`,
      corpo: [h("h3", { class: "rotulo" }, "Equipe"), h("ul", { class: "lista cartao" }, equipe),
        h("h3", { class: "rotulo" }, "Músicas"), h("ul", { class: "lista cartao" }, musicas)],
      rodape: () => [h("button", { class: "btn primario", onclick: () => modoEnsaio(escala, culto, 0) }, icone("livro"), "Modo ensaio")],
    });
  }

  async function enviarResposta(pessoa, periodo, rascunho) {
    if (!rascunho.marcas.size) return avisar("Marque pelo menos um dia: posso (verde) ou não posso (vermelho).");
    const r = montarResposta(pessoa.id, periodo, rascunho.marcas, rascunho.obs);
    if (ui.coordena) {
      mudou(() => guardarResposta(r));
      return avisarAjuste("Disponibilidade salva.");
    }
    try {
      if (!armazem.db) throw new Error("sem servidor");
      await armazem.db.collection("respostas").doc(r.id).set(r);
      guardarResposta(r);
      render();
      painel({ titulo: "Recebido, obrigado!", sub: `${resumoMarcas(rascunho.marcas)[0].toUpperCase()}${resumoMarcas(rascunho.marcas).slice(1)}. Se mudar algo, é só abrir o link de novo.`, corpo: h("p", { class: "muted" }, "A escala sai assim que todos responderem."), foco: "header .btn" });
    } catch (e) {
      // Sem permissão para gravar: a pessoa manda o código pelo WhatsApp.
      const texto = E.textoResposta(state, r);
      const pre = h("pre", { class: "texto" }, texto);
      painel({
        titulo: "Mande pelo WhatsApp",
        sub: "Não deu para salvar direto daqui. Copie e mande para quem faz a escala.",
        corpo: pre,
        rodape: () => [h("button", { class: "btn primario", onclick: () => copiar(texto, pre) }, icone("copiar"), "Copiar")],
        foco: "footer .btn",
      });
    }
  }

  /** Cultos de um mês, por data: os das escalas (com equipe) e, onde não há escala, os da semana configurada. */
  function cultosDoMes(ano, mes) {
    const inicio = E.isoData(new Date(ano, mes, 1, 12));
    const fim = E.isoData(new Date(ano, mes + 1, 0, 12));
    const porData = {};
    const por = (d) => (porData[d] = porData[d] || []);
    // Dias que já passaram ficam vazios: as escalas cumpridas estão no arquivo.
    const deHoje = (d) => d >= hoje();
    for (const e of state.escalas) {
      for (const c of e.cultos) if (c.data >= inicio && c.data <= fim && deHoje(c.data)) por(c.data).push({ hora: c.hora, nome: c.nome, solene: !!c.solene, escala: e, culto: c });
    }
    const coberto = (d) => state.escalas.some((e) => e.inicio <= d && e.fim >= d);
    for (const o of E.listarOcorrencias(state.cultos, inicio, fim)) {
      if (!deHoje(o.data) || coberto(o.data)) continue;
      const c = porId(state.cultos, o.cultoId);
      if (c) por(o.data).push({ hora: c.hora, nome: c.nome, solene: !!c.solene, escala: null, culto: null });
    }
    for (const lista of Object.values(porData)) lista.sort((a, b) => (a.hora || "").localeCompare(b.hora || ""));
    return porData;
  }

  function compromisso(item) {
    const lider = item.escala ? E.liderDe(item.escala, item.culto) || item.culto : null;
    const pessoas = lider ? lider.equipe.map((v) => porId(state.pessoas, v.pessoaId)).filter(Boolean) : [];
    const sub = item.escala ? `${pessoas.length} ${pessoas.length === 1 ? "pessoa" : "pessoas"} · ${lider.musicas.filter((m) => m.id).length} músicas` : "Ainda sem escala";
    const conteudo = [h("span", { class: "h" }, item.hora || "—"),
      h("span", { class: "encolhe" }, h("span", { class: "t" }, item.nome), h("br"), h("span", { class: "s" }, sub)),
      h("span", { class: "selos linha-icone" }, item.solene ? h("span", { class: "selo solene" }, "Solene") : null, item.escala ? icone("dir") : null)];
    return item.escala
      ? h("button", { class: "compromisso", onclick: () => abrirCulto(item.escala, lider.id) }, conteudo)
      : h("div", { class: "compromisso" }, conteudo);
  }

  function calendarioCultos() {
    if (!ui.agendaMes) ui.agendaMes = hoje().slice(0, 7);
    const [ano, mes] = ui.agendaMes.split("-").map(Number);
    const porData = cultosDoMes(ano, mes - 1);
    const datas = Object.keys(porData).sort();
    if (!ui.agendaDia || ui.agendaDia.slice(0, 7) !== ui.agendaMes) ui.agendaDia = datas.find((d) => d >= hoje()) || datas[0] || `${ui.agendaMes}-01`;
    const trocarMes = (delta) => {
      const d = new Date(ano, mes - 1 + delta, 1, 12);
      ui.agendaMes = E.isoData(d).slice(0, 7);
      ui.agendaDia = null;
      render();
    };
    const titulo = `${E.MESES[mes - 1][0].toUpperCase()}${E.MESES[mes - 1].slice(1)} de ${ano}`;
    const cab = h("div", { class: "mes-cab" },
      h("h2", { "aria-live": "polite" }, titulo),
      h("button", { class: "btn texto mini", onclick: () => { ui.agendaMes = hoje().slice(0, 7); ui.agendaDia = hoje(); render(); } }, "Hoje"),
      h("button", { class: "btn icone", "aria-label": "Mês anterior", onclick: () => trocarMes(-1) }, icone("esq")),
      h("button", { class: "btn icone", "aria-label": "Próximo mês", onclick: () => trocarMes(1) }, icone("dir")));
    if (ui.agendaModo === "lista") {
      return [h("section", { class: "cartao" }, cab,
        datas.length ? h("div", { class: "lista-dias" }, datas.map((d) => h("div", {}, h("h3", {}, E.formatarData(d, "longa"), d === hoje() ? " · hoje" : ""), h("div", { class: "compromissos sem-recuo" }, porData[d].map(compromisso)))))
          : h("div", { class: "secao" }, h("p", { class: "muted" }, "Nenhum culto neste mês.")))];
    }
    const celulas = [];
    const primeiro = new Date(ano, mes - 1, 1, 12).getDay();
    const total = new Date(ano, mes, 0, 12).getDate();
    for (let i = 0; i < primeiro; i++) celulas.push(h("span", { "aria-hidden": "true" }));
    for (let n = 1; n <= total; n++) {
      const iso = E.isoData(new Date(ano, mes - 1, n, 12));
      const itens = porData[iso] || [];
      celulas.push(h("button", {
        type: "button", class: `${itens.length ? "tem" : ""}${iso === hoje() ? " hoje" : ""}`, "aria-pressed": String(iso === ui.agendaDia),
        "aria-label": `${E.formatarData(iso, "longa")}${itens.length ? `: ${itens.map((x) => `${x.nome} às ${x.hora}`).join(", ")}` : ", sem culto"}`,
        onclick: () => { ui.agendaDia = iso; render(); if (celular()) { const d = document.getElementById("agenda-dia"); if (d) d.scrollIntoView({ behavior: "smooth", block: "start" }); } },
      }, String(n), h("span", { class: "pontos", "aria-hidden": "true" }, itens.slice(0, 3).map((x) => h("i", { class: !x.escala ? "sem" : x.solene ? "solene" : null })))));
    }
    const doDia = porData[ui.agendaDia] || [];
    const semEscala = doDia.some((x) => !x.escala);
    return [
      h("section", { class: "cartao" }, cab,
        h("div", { class: "cal" }, h("div", { class: "semana", "aria-hidden": "true" }, E.DIAS_CURTOS.map((d) => h("span", {}, d))), h("div", { class: "grade" }, celulas)),
        h("div", { class: "legenda" }, h("span", {}, h("i"), "Culto com escala"), h("span", {}, h("i", { class: "solene" }), "Culto solene"), h("span", {}, h("i", { class: "sem" }), "Sem escala"))),
      h("section", { class: "cartao", id: "agenda-dia", style: "scroll-margin-top: 76px" },
        h("div", { class: "cartao-cab recuo-baixo-3" }, h("h2", {}, icone("relogio"), E.formatarData(ui.agendaDia, "longa"))),
        doDia.length ? h("div", { class: "compromissos" }, doDia.map(compromisso))
          : ui.agendaDia < hoje() ? h("div", { class: "secao sem-recuo-topo" }, h("p", { class: "muted" }, "Este dia já passou. As escalas cumpridas ficam no arquivo."), botaoArquivo())
          : h("div", { class: "secao sem-recuo-topo" }, h("p", { class: "muted" }, "Nenhum culto neste dia.")),
        semEscala ? h("div", { class: "rodape-cartao" }, h("button", { class: "btn tonal", onclick: novaEscala }, icone("calendarioMais"), "Criar escala")) : null),
    ];
  }

  /** Agenda: calendário dos cultos e, abaixo, o pedido e a grade de disponibilidade. */
  function telaAgenda() {
    const periodo = pedidoAtual();
    const dias = diasParaMarcar(periodo);
    const ativas = state.pessoas.filter((p) => p.ativo !== false).sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
    const respostaDa = (p) => (state.respostas || []).find((r) => r.id === E.idResposta(p.id, periodo.inicio));
    const responderam = ativas.filter(respostaDa);
    const existente = state.escalas.find((e) => e.inicio === periodo.inicio && e.fim === periodo.fim);
    const pct = ativas.length ? Math.round((responderam.length / ativas.length) * 100) : 0;

    const eu = quemSouEu();
    // Na grade: você primeiro, depois quem respondeu e, por último, quem ainda não respondeu.
    const daFuncao = ativas.filter((p) => fazFuncao(p, ui.agendaFuncao));
    const ordem = [...daFuncao].sort((a, b) => (b === eu) - (a === eu) || (!respostaDa(a)) - (!respostaDa(b)));
    const faltam = daFuncao.filter((p) => !respostaDa(p));
    const marca = (v) => h("span", { class: "marca-dia", "aria-hidden": "true" }, v === "sim" ? icone("ok") : v === "nao" ? icone("fechar") : "–");
    const tabela = h("table", { class: "grade-disp" },
      h("thead", {}, h("tr", {}, h("th", { scope: "col" }, "Pessoa"), dias.map((d) => h("th", { scope: "col", class: "num" }, h("span", { class: "dia-sem" }, E.DIAS_CURTOS[E.diaSemana(d.data)]), h("span", { class: "dia-num" }, E.formatarData(d.data, "curta")))))),
      h("tbody", {}, ordem.map((p) => {
        const r = respostaDa(p);
        const editar = () => editarDisponibilidade(p);
        return h("tr", { class: `linha-pessoa${p === eu ? " eu" : ""}${r ? "" : " sem-resposta"}`, onclick: (e) => { if (!e.target.closest("button")) editar(); } },
          h("th", { scope: "row" }, h("button", { class: "nome-pessoa", onclick: editar, "aria-label": `${p.nome}${p === eu ? " (você)" : ""}: ${r ? "respondeu" : "ainda não respondeu"}. Marcar ou alterar os dias` },
            avatar(p), h("span", { class: "nome" }, p.nome), p === eu ? h("span", { class: "selo info" }, "Você") : null,
            r && r.obs ? h("span", { class: "tem-recado", title: "Deixou recado" }, icone("nota2")) : null,
            h("span", { class: "lapis" }, icone("editar")))),
          dias.map((d) => {
            const v = E.disponivelEm(state, p.id, d.data);
            return h("td", { class: `disp ${v || "sem"}`, "aria-label": `${p.nome}, ${E.formatarData(d.data, "dia")}: ${v === "sim" ? "pode" : v === "nao" ? "não pode" : r ? "não marcou" : "não respondeu"}` }, marca(v));
          }));
      })),
      h("tfoot", {}, h("tr", {}, h("th", { scope: "row" }, ui.agendaFuncao ? `Podem (${E.nomeFuncao(state, ui.agendaFuncao).toLowerCase()})` : "Podem"), dias.map((d) => {
        const n = daFuncao.filter((p) => E.disponivelEm(state, p.id, d.data) === "sim").length;
        return h("td", { class: `num${n ? "" : " ninguem"}` }, String(n));
      }))));

    const recados = responderam.filter((p) => respostaDa(p).obs);
    const modo = (id, nome, ic) => h("button", { "aria-pressed": String(ui.agendaModo === id), onclick: () => { ui.agendaModo = id; render(); } }, icone(ic), nome);
    return h("div", { class: "tela" },
      h("div", { class: "cabecalho" },
        h("div", {}, h("h1", {}, "Agenda"), h("p", { class: "muted" }, "Os cultos do mês e a disponibilidade da equipe.")),
        h("div", { class: "segmentado", role: "group", "aria-label": "Ver como" }, modo("mes", "Mês", "grade"), modo("lista", "Lista", "lista"))),
      h("div", { class: "agenda-grade" }, calendarioCultos()),

      h("div", { class: "cabecalho recuo-topo-4" },
        h("div", {}, h("h2", { class: "texto-xl" }, "Disponibilidade"),
          h("p", { class: "small muted" }, `Dias de culto de ${E.formatarPeriodo(periodo.inicio, periodo.fim)} · ${dias.length} ${dias.length === 1 ? "dia" : "dias"}`))),
      cartaoMinhaDisponibilidade(periodo, dias, ativas, respostaDa, eu),

      dias.length ? h("section", { class: "cartao recorte respostas-equipe" },
        h("div", { class: "cartao-cab" }, h("h2", {}, icone("pessoas"), "Respostas da equipe"),
          h("span", { class: `selo ${faltam.length ? "neutro" : "ok"}` }, `${responderam.length} de ${ativas.length}`)),
        h("div", { class: "secao" },
          h("div", { class: "progresso", role: "progressbar", "aria-valuemin": 0, "aria-valuemax": ativas.length, "aria-valuenow": responderam.length, "aria-label": "Respostas" },
            h("div", { class: "barra" }, h("span", { style: `width:${pct}%` }))),
          filtroFuncoes(ativas, ui.agendaFuncao, (id) => { ui.agendaFuncao = id; render(); }),
          faltam.length ? h("div", { class: "faltam" }, h("span", { class: "small muted" }, "Ainda não responderam:"),
            faltam.map((p) => h("button", { class: "chip mini-chip", onclick: () => editarDisponibilidade(p), "aria-label": `${p.nome} ainda não respondeu. Marcar por essa pessoa` }, p.nome))) : null,
          h("div", { class: "legenda-disp", "aria-hidden": "true" },
            h("span", {}, h("span", { class: "marca-dia sim" }, icone("ok")), "pode"),
            h("span", {}, h("span", { class: "marca-dia nao" }, icone("fechar")), "não pode"),
            h("span", {}, h("span", { class: "marca-dia sem" }, "–"), "sem resposta"),
            h("span", { class: "dica" }, icone("editar"), "toque numa linha para marcar por essa pessoa"))),
        h("div", { class: "rolagem-tabela" }, tabela))
        : h("div", { class: "estado-vazio" }, h("p", {}, "Nenhum culto ativo neste período.")),
      recados.length ? h("section", { class: "cartao secao" }, h("span", { class: "rotulo" }, "Recados"), recados.map((p) => h("p", { class: "nota" }, h("b", {}, `${p.nome}: `), respostaDa(p).obs))) : null,

      h("section", { class: "cartao organiza" },
        h("div", { class: "cartao-cab" }, h("h2", {}, icone("ajustes"), "Para quem monta a escala")),
        h("div", { class: "secao sem-recuo-topo" },
          h("button", { class: "periodo-linha", onclick: mudarPeriodo, "aria-label": `Período do pedido: ${E.formatarPeriodo(periodo.inicio, periodo.fim)}. Mudar` },
            icone("calendario"), h("span", {}, h("b", {}, E.formatarPeriodo(periodo.inicio, periodo.fim)), h("br"), h("span", { class: "small muted" }, "Período do pedido · toque para mudar")), icone("dir")),
          h("div", { class: "barra-painel" },
            h("button", { class: "btn tonal", onclick: () => pedirNoWhatsApp(periodo, dias) }, icone("enviar"), "Pedir no WhatsApp"),
            h("button", { class: "btn", onclick: colarRespostas }, icone("colar"), "Colar respostas")),
          h("button", { class: "btn primario largo", onclick: () => gerarComRespostas(periodo, existente) }, icone("sortear"), existente ? "Atualizar a escala com as respostas" : "Gerar a escala com as respostas"))));
  }

  /** Quem está usando este aparelho (escolhido na tela de disponibilidade), se já se identificou. */
  function quemSouEu() {
    let id = ui.respostaPessoa;
    if (!id) { try { id = localStorage.getItem(CHAVE_PESSOA); } catch (e) { /* sem armazenamento */ } }
    const p = porId(state.pessoas, id);
    return p && p.ativo !== false ? p : null;
  }

  /**
   * O primeiro passo de quem abre a Agenda: marcar os próprios dias. Quem já se identificou vê os seus
   * dias e um botão grande; quem não, escolhe o nome ali mesmo.
   */
  function cartaoMinhaDisponibilidade(periodo, dias, ativas, respostaDa, eu) {
    const ir = (p) => {
      ui.respostaPessoa = p.id;
      ui.resposta = null;
      try { localStorage.setItem(CHAVE_PESSOA, p.id); } catch (e) { /* sem armazenamento */ }
      irPara("disponibilidade");
    };
    const passos = h("ol", { class: "passos-disp" },
      h("li", {}, h("b", {}, "1"), eu ? "Toque em marcar meus dias" : "Toque no seu nome"),
      h("li", {}, h("b", {}, "2"), "Marque cada dia: ", h("span", { class: "marca-dia sim" }, icone("ok")), "posso ou ", h("span", { class: "marca-dia nao" }, icone("fechar")), "não posso"),
      h("li", {}, h("b", {}, "3"), "Toque em Enviar"));
    if (!eu) {
      return h("section", { class: "cartao minha-disp" },
        h("div", {}, h("h2", {}, "Marque a sua disponibilidade"), h("p", { class: "muted" }, "Leva menos de um minuto. A escala é montada com essas respostas.")),
        passos,
        h("div", { class: "pilha pilha-2" }, h("span", { class: "rotulo" }, "Quem é você?"),
          h("div", { class: "nomes-rapidos" }, ativas.map((p) => h("button", { class: "nome-rapido", onclick: () => ir(p) }, avatar(p), p.nome)))));
    }
    const r = respostaDa(eu);
    const conta = { sim: 0, nao: 0, sem: 0 };
    const meusDias = dias.map((d) => {
      const v = E.disponivelEm(state, eu.id, d.data);
      conta[v || "sem"]++;
      return h("button", { class: "meu-dia", "data-estado": v || "sem", onclick: () => ir(eu), "aria-label": `${E.formatarData(d.data, "dia")}: ${v === "sim" ? "posso" : v === "nao" ? "não posso" : "sem marcar"}` },
        h("span", { class: "small" }, E.DIAS_CURTOS[E.diaSemana(d.data)]), h("b", {}, E.formatarData(d.data, "curta")),
        h("span", { class: "marca-dia", "aria-hidden": "true" }, v === "sim" ? icone("ok") : v === "nao" ? icone("fechar") : "–"));
    });
    const titulo = !r ? "Você ainda não marcou seus dias" : conta.sem ? `Faltam ${conta.sem} ${conta.sem === 1 ? "dia" : "dias"} para marcar` : "Seus dias estão marcados";
    return h("section", { class: `cartao minha-disp${r && !conta.sem ? " feita" : ""}` },
      h("div", { class: "minha-cab" },
        avatar(eu, "grande"),
        h("div", { class: "encolhe" }, h("span", { class: "rotulo" }, eu.nome), h("h2", {}, titulo),
          r ? h("p", { class: "small muted" }, `${conta.sim} posso · ${conta.nao} não posso${conta.sem ? ` · ${conta.sem} sem marcar` : ""} · enviado em ${E.formatarData(r.em.slice(0, 10), "curta")}`) : null)),
      h("div", { class: "meus-dias", role: "group", "aria-label": "Seus dias" }, meusDias),
      conta.sem === dias.length ? passos : null,
      h("div", { class: "acoes" },
        h("button", { class: "btn primario", onclick: () => ir(eu) }, icone(r && !conta.sem ? "editar" : "certo"), r && !conta.sem ? "Alterar meus dias" : "Marcar meus dias"),
        h("button", { class: "btn texto", onclick: () => { ui.respostaPessoa = null; try { localStorage.removeItem(CHAVE_PESSOA); } catch (e) { /* sem armazenamento */ } render(); } }, `Não sou ${eu.nome.split(" ")[0]}`)));
  }

  function mudarPeriodo() {
    const atual = pedidoAtual();
    const f = { inicio: atual.inicio, fim: atual.fim };
    const inicioEl = h("input", { type: "date", id: "ped-inicio", value: f.inicio, onchange: (e) => { f.inicio = e.target.value || f.inicio; } });
    const fimEl = h("input", { type: "date", id: "ped-fim", value: f.fim, onchange: (e) => { f.fim = e.target.value || f.fim; } });
    const rapido = (nome, ini, fim) => h("button", { class: "btn", onclick: () => { f.inicio = ini; f.fim = fim; inicioEl.value = ini; fimEl.value = fim; } }, nome);
    const dom = proximoDomingo();
    const mes = proximoMes();
    painel({
      titulo: "Período do pedido",
      sub: "A equipe marca a disponibilidade para estes dias.",
      corpo: [
        h("div", { class: "acoes" }, rapido("Próximas 2 semanas", dom, E.somarDias(dom, 13)), rapido("Próximo mês", `${mes}-01`, E.fimDoMes(mes))),
        h("div", { class: "grade-campos" }, h("label", { class: "campo" }, "De", inicioEl), h("label", { class: "campo" }, "Até", fimEl)),
      ],
      rodape: (fechar) => [h("button", { class: "btn primario", onclick: () => {
        if (f.fim < f.inicio) return erroNoCampo("#ped-fim", "A data final vem antes da inicial.");
        fechar(true);
        mudou(() => { state.pedido = { inicio: f.inicio, fim: f.fim }; });
      } }, "Salvar")],
      foco: ".acoes .btn",
    });
  }

  /** Lembrete só para quem ainda não respondeu, pronto para o grupo ou para mandar a cada um. */
  function lembrarQuemFalta(periodo, faltam) {
    const link = (state.igreja && state.igreja.link) || "";
    const texto = [
      `🙏 *Disponibilidade do louvor* · _${E.formatarPeriodo(periodo.inicio, periodo.fim)}_`,
      "",
      `Ainda falta marcar: ${faltam.map((p) => p.nome).join(", ")}.`,
      "Quem não marcar um dia não entra na escala nele.",
      link ? `É rapidinho: ${link}#disponibilidade` : "Respondam aqui com os dias em que podem e os que não podem.",
    ].join("\n");
    const pre = h("pre", { class: "texto" }, texto);
    painel({
      titulo: `Lembrar ${faltam.length} ${faltam.length === 1 ? "pessoa" : "pessoas"}`,
      sub: "Mensagem só com quem ainda não respondeu.",
      corpo: pre,
      rodape: () => [h("button", { class: "btn" , onclick: () => copiar(texto, pre) }, icone("copiar"), "Copiar"), h("button", { class: "btn zap", onclick: () => compartilharTexto(texto, pre) }, icone("whatsapp"), "Enviar")],
      foco: "footer .btn.zap",
    });
  }

  function pedirNoWhatsApp(periodo, dias) {
    const igreja = (state.igreja && state.igreja.nome) || "";
    const link = (state.igreja && state.igreja.link) || "";
    const texto = [
      `*Disponibilidade do louvor*${igreja ? ` · ${igreja}` : ""}`,
      `_${E.formatarPeriodo(periodo.inicio, periodo.fim)}_`,
      "",
      link ? "Marque no link os dias em que você pode e os que não pode servir:" : "Responda com os dias em que você pode e os que não pode servir:",
      link ? `${link}#disponibilidade` : "",
      "",
      "Dias de culto:",
      ...dias.map((d) => `• ${E.formatarData(d.data, "dia")} · ${d.cultos.map((c) => horaCurta(c.hora)).join(" e ")}`),
      "",
      link ? "Se o link não abrir, responda aqui com os dias em que pode e os que não pode." : "",
    ].filter((l, i, a) => l || (i > 0 && a[i - 1])).join("\n").trim();
    const pre = h("pre", { class: "texto" }, texto);
    painel({
      titulo: "Pedir disponibilidade",
      sub: link ? "Cole no grupo do louvor. Quem abrir o link marca os dias num calendário." : "Quem receber responde com os dias em que pode.",
      corpo: pre,
      rodape: () => [h("button", { class: "btn primario", onclick: () => copiar(texto, pre) }, icone("copiar"), "Copiar texto")],
      foco: "footer .btn",
    });
  }

  function colarRespostas() {
    const area = h("textarea", { id: "colar-respostas", rows: 6, placeholder: "Cole aqui as mensagens com o código #disp que a equipe mandou" });
    const previa = h("p", { class: "small muted" }, "Cole uma ou várias mensagens de uma vez.");
    let lidas = [];
    area.addEventListener("input", () => {
      lidas = E.lerRespostas(state, area.value);
      previa.textContent = lidas.length ? lidas.map((r) => `${(porId(state.pessoas, r.pessoaId) || {}).nome}: ${resumoMarcas(marcasDe(r, r))}`).join(" · ") : "Nenhum código #disp encontrado ainda.";
    });
    painel({
      titulo: "Colar respostas",
      sub: "Para quem mandou a disponibilidade pelo WhatsApp.",
      corpo: [area, previa],
      rodape: (fechar) => [h("button", { class: "btn primario", onclick: () => {
        if (!lidas.length) return avisar("Nenhuma resposta para salvar.");
        fechar(true);
        const lote = lidas;
        comDesfazer(`${lote.length} ${lote.length === 1 ? "resposta salva" : "respostas salvas"}. A escala se ajusta com elas.`, () => lote.forEach(guardarResposta));
        ui.ajuste = "";
      } }, "Salvar respostas")],
      foco: "#colar-respostas",
    });
  }

  function editarDisponibilidade(pessoa) {
    const periodo = pedidoAtual();
    const id = E.idResposta(pessoa.id, periodo.inicio);
    const existente = (state.respostas || []).find((r) => r.id === id);
    const { marcas } = marcasIniciais(pessoa.id, periodo, existente);
    let obs = existente ? existente.obs || "" : "";
    const cal = calendario(periodo, marcas);
    painel({
      titulo: `Disponibilidade de ${pessoa.nome}`,
      sub: existente ? `Respondida em ${E.formatarData(existente.em.slice(0, 10), "curta")}` : "Ainda não respondeu. Um toque: pode · dois: não pode · três: sem marcar.",
      corpo: [
        legendaMarcas(),
        cal.el,
        cal.botoes("Pode"),
        h("label", { class: "campo" }, "Recado", h("textarea", { rows: 2, value: obs, oninput: (e) => { obs = e.target.value; } })),
      ],
      rodape: (fechar) => [
        existente ? h("button", { class: "btn perigo empurra", onclick: () => { fechar(true); comDesfazer("Resposta apagada.", () => { state.respostas = state.respostas.filter((r) => r.id !== id); ajustarEscalas(); }); } }, icone("lixo"), "Apagar") : null,
        h("button", { class: "btn primario", onclick: () => {
          fechar(true);
          mudou(() => guardarResposta(montarResposta(pessoa.id, periodo, marcas, obs)));
          avisarAjuste(`Disponibilidade de ${pessoa.nome} salva.`);
        } }, "Salvar"),
      ],
      foco: ".dia-culto",
    });
  }

  function gerarComRespostas(periodo, existente) {
    const faltam = state.pessoas.filter((p) => p.ativo !== false && !(state.respostas || []).some((r) => r.id === E.idResposta(p.id, periodo.inicio))).length;
    const gerar = () => {
      if (existente) {
        const nova = E.gerarEscala(state, { inicio: periodo.inicio, fim: periodo.fim }, existente);
        comDesfazer(`Escala atualizada com as respostas. O que estava fixado foi mantido.${avisoVazias(nova)}`, () => {
          state.escalas[state.escalas.indexOf(existente)] = nova;
          ui.escalaId = existente.id;
        });
      } else {
        const esc = E.gerarEscala(state, { inicio: periodo.inicio, fim: periodo.fim, tipo: "personalizado" });
        mudou(() => { state.escalas.push(esc); ui.escalaId = esc.id; state.pedido = null; });
        avisar(`Escala criada com ${esc.cultos.length} cultos.${avisoVazias(esc)}`);
      }
      irPara("escala");
    };
    if (!faltam) return gerar();
    painel({
      titulo: `${faltam} ${faltam === 1 ? "pessoa ainda não respondeu" : "pessoas ainda não responderam"}`,
      sub: E.soQuemPode(state) ? "Só entra na escala quem marcou \"posso\" no dia; quem não respondeu fica de fora." : "Quem não respondeu pode entrar, mas só depois de quem confirmou que pode.",
      corpo: h("p", { class: "muted" }, "Dá para gerar agora e atualizar depois, quando chegarem as outras respostas. O que você fixar à mão é mantido."),
      rodape: (fechar) => [h("button", { class: "btn" , onclick: () => fechar() }, "Esperar"), h("button", { class: "btn primario", onclick: () => { fechar(true); gerar(); } }, "Gerar agora")],
      foco: "footer .btn.primario",
    });
  }

  /* ---------------------------------------------------------- músicas */

  /** Por música: última vez (até hoje), próxima vez programada e quantos dias foi tocada nos últimos 90 dias. */
  function usosMusicas() {
    const mapa = {};
    const desde90 = E.somarDias(hoje(), -90);
    const marcar = (id, data) => {
      const u = (mapa[id] = mapa[id] || { ultima: null, proxima: null, dias90: new Set() });
      if (data <= hoje()) {
        if (!u.ultima || data > u.ultima) u.ultima = data;
        if (data > desde90) u.dias90.add(data);
      } else if (!u.proxima || data < u.proxima) u.proxima = data;
    };
    for (const m of state.musicas) if (m.ultimaVez) marcar(m.id, m.ultimaVez);
    for (const e of state.escalas) for (const c of e.cultos) if (!E.liderMusical(e, c)) for (const v of c.musicas) if (v.id) marcar(v.id, c.data);
    return mapa;
  }

  const fazFuncao = (p, f) => !f || (p.funcoes || []).includes(f) || (p.apoio || []).includes(f);

  /** Fileira de filtros por função (Equipe e Agenda): "Todas" e uma por função, com a contagem. */
  function filtroFuncoes(pessoas, atual, aoMudar) {
    const chip = (id, nome, n, ic) => h("button", { class: "chip", "aria-pressed": String(atual === id), onclick: () => aoMudar(id) }, ic, nome, h("span", { class: "conta" }, String(n)));
    return h("div", { class: "rolagem-x", role: "group", "aria-label": "Filtrar por função" },
      chip("", "Todas as funções", pessoas.length),
      state.funcoes.map((f) => {
        const n = pessoas.filter((p) => fazFuncao(p, f.id)).length;
        return n ? chip(f.id, f.nome, n, icone(visualDaFuncao(f.id).icone)) : null;
      }));
  }

  const diasDesde = (iso) => Math.round((E.parseData(hoje()) - E.parseData(iso)) / 86400000);
  const SEM_USO = { ultima: null, proxima: null, dias90: new Set() };

  /** Filtros pelo uso das músicas (Músicas e escolha de música na escala). `u` vem de usosMusicas(). */
  const FILTROS_USO = [
    { id: "todas", nome: "Todas", fn: () => true },
    { id: "descanso", nome: "Sem tocar há 2+ meses", fn: (u) => !u.ultima || diasDesde(u.ultima) > 60 },
    { id: "recentes", nome: "Tocadas no último mês", fn: (u) => !!u.ultima && diasDesde(u.ultima) <= 30 },
    { id: "nunca", nome: "Nunca tocadas", fn: (u) => !u.ultima && !u.proxima },
    { id: "programadas", nome: "Já programadas", fn: (u) => !!u.proxima },
  ];
  // Mais tempo sem tocar primeiro (nunca tocada vem antes de todas).
  const porMaisTempoSemTocar = (ua, ub) => String(ua.ultima || "").localeCompare(String(ub.ultima || ""));

  function telaMusicas() {
    const FILTROS = [
      { id: "todas", nome: "Todas", fn: () => true },
      { id: "escolher", nome: "Para escolher", fn: (m) => !!E.grupoParaEscolher(m) && m.ativo !== false },
      { id: "hino", nome: "Salmos e Hinos", fn: (m) => m.tipo === "hino" },
      { id: "louvor", nome: "Louvores", fn: (m) => m.tipo === "louvor" },
      { id: "solene", nome: "Aptas ao solene", fn: (m) => E.aptaSolene(state, m) && m.ativo !== false },
      { id: "fora", nome: "Fora do rodízio", fn: (m) => m.ativo === false },
    ];
    const usos = usosMusicas();
    const lista = h("div", { class: "cartao recorte" });
    const PRINCIPAIS = ["trinitario", "cristocentrico", "doutrinario"];
    const contagem = h("p", { class: "small muted", "aria-live": "polite" });
    const desenhar = () => {
      const f = FILTROS.find((x) => x.id === ui.filtro) || FILTROS[0];
      const q = E.normalizar(ui.busca);
      const fu = FILTROS_USO.find((x) => x.id === ui.uso) || FILTROS_USO[0];
      const uso = (m) => usos[m.id] || SEM_USO;
      const padrao = (a, b) => a.tipo.localeCompare(b.tipo) || String(a.numero).localeCompare(String(b.numero), "pt-BR", { numeric: true }) || a.titulo.localeCompare(b.titulo, "pt-BR");
      const ORDENS = {
        padrao,
        az: (a, b) => E.normalizar(a.titulo || a.numero).localeCompare(E.normalizar(b.titulo || b.numero), "pt-BR"),
        descanso: (a, b) => porMaisTempoSemTocar(uso(a), uso(b)) || padrao(a, b),
        recentes: (a, b) => String(uso(b).ultima || "").localeCompare(String(uso(a).ultima || "")) || padrao(a, b),
        mais: (a, b) => uso(b).dias90.size - uso(a).dias90.size || padrao(a, b),
      };
      const base = state.musicas.filter((m) => f.fn(m) && fu.fn(uso(m)) && (!ui.tema || E.hinoNoAssunto(m, ui.tema)));
      // Primeiro o que bate no número, título, autor ou assunto; depois o que só bate na letra (com o trecho).
      const qq = paraBusca(ui.busca);
      const noTitulo = base.filter((m) => !q || E.normalizar(`${m.numero} ${m.titulo} ${m.autor} ${assuntoDe(m)}`).includes(q) || (qq && paraBusca(`${m.numero} ${m.titulo}`).includes(qq))).sort(ORDENS[ui.ordemMusicas] || padrao);
      const trechos = new Map();
      const naLetra = qq.length >= 4 ? base.filter((m) => !noTitulo.includes(m) && (() => { const t = trechoDaLetra(m, qq); if (t) trechos.set(m.id, t); return !!t; })()).sort(ORDENS[ui.ordemMusicas] || padrao) : [];
      const itens = noTitulo.concat(naLetra);
      contagem.textContent = `${itens.length} de ${state.musicas.length} músicas`;
      const linhaM = (m) => {
        const u = usos[m.id] || {};
        const temas = (m.tags || []).map((t) => (porId(state.tags, t) || { nome: t }).nome).join(", ");
        const vezes = u.dias90 ? u.dias90.size : 0;
        const quando = [u.ultima ? `cantada em ${E.formatarData(u.ultima, "curta")}` : "", vezes > 1 ? `${vezes}× em 90 dias` : "", u.proxima ? `próxima: ${E.formatarData(u.proxima, "curta")}` : ""].filter(Boolean).join(" · ");
        const destaques = (m.tags || []).filter((t) => PRINCIPAIS.includes(t));
        const outras = (m.tags || []).filter((t) => !PRINCIPAIS.includes(t)).map((t) => (porId(state.tags, t) || { nome: t }).nome).join(", ");
        return h("li", { class: "musica-linha" },
          h("button", { class: "linha", onclick: () => (modoIntegrante() ? (letraDe(m) ? verLetra(m) : m.link ? window.open(m.link, "_blank", "noopener") : avisar("Esta música ainda não tem letra nem link.")) : editarMusica(m)), "aria-label": `${E.rotuloMusica(m)}. ${modoIntegrante() ? "Ver letra" : "Editar"}` },
            h("span", { class: `marcador ${m.tipo === "louvor" ? "louvor" : "hino"}`, "aria-hidden": "true" }, m.tipo === "louvor" ? icone("musica") : m.numero ? `SH ${m.numero}` : "SH"),
            h("span", {},
              h("span", { class: "titulo" }, m.titulo || `Salmos e Hinos nº ${m.numero}`), m.ativo === false ? h("span", { class: "selo neutro", style: "margin-left:var(--e-15)" }, "Fora do rodízio") : null, h("br"),
              h("span", { class: "sub" }, [assuntoDe(m), m.autor, m.tom ? `tom ${m.tom}` : "", outras || (destaques.length ? "" : temas || (assuntoDe(m) ? "" : "sem etiquetas")), quando].filter(Boolean).join(" · ")),
              trechos.has(m.id) ? [h("br"), h("span", { class: "sub trecho-letra" }, icone("livro"), `“${trechos.get(m.id)}”`)] : null,
              destaques.length ? h("span", { class: "etiquetas" }, destaques.map((t) => h("span", { class: "selo info" }, E.nomeTag(state, t)))) : null),
            E.aptaSolene(state, m) ? h("span", { class: "selo solene", title: "Segue a orientação do culto solene" }, "Solene") : h("span")),
          h("span", { style: "display:flex;margin-right:var(--e-2)" },
            letraDe(m) ? h("button", { class: "btn icone", "aria-label": `Letra de ${E.rotuloMusica(m)}`, title: "Letra", onclick: () => verLetra(m) }, icone("livro")) : null,
            m.link ? h("a", { class: "btn icone", href: m.link, target: "_blank", rel: "noopener", "aria-label": `Ouvir ${m.titulo} no YouTube` }, icone("play")) : null));
      };
      // "Para escolher": as músicas cristocêntricas e doutrinárias, separadas pelo que cantam.
      const emGrupos = () => E.GRUPOS_ESCOLHER.map((g) => {
        const doGrupo = itens.filter((m) => E.grupoParaEscolher(m) === g.id);
        return doGrupo.length ? h("section", { class: "grupo-escolher" },
          h("header", {}, h("h2", {}, g.nome, h("span", { class: "selo neutro" }, String(doGrupo.length))), h("p", {}, g.explica)),
          h("ul", { class: "lista" }, doGrupo.map(linhaM))) : null;
      });
      lista.replaceChildren(itens.length ? (ui.filtro === "escolher" ? h("div", {}, emGrupos()) : h("ul", { class: "lista" }, itens.map(linhaM))) : h("div", { class: "estado-vazio sem-borda" }, h("span", { class: "estado-vazio-icone" }, icone("busca")), h("p", {}, state.musicas.length ? "Nenhuma música com essa busca ou filtro." : "Repertório vazio. Importe a lista de Salmos e Hinos e a de louvores.")));
    };
    desenhar();
    if (!window.EscalaLetras) carregarLetras().then(() => { if (ui.tela === "musicas") desenhar(); }).catch(() => { /* sem letras: a lista funciona igual */ });
    const r = state.regras;
    const nomes = (ts) => (ts || []).map((t) => E.nomeTag(state, t)).join(" e ") || "qualquer etiqueta";
    return h("div", { class: "tela" },
      h("div", { class: "cabecalho" },
        h("div", {}, h("h1", {}, "Músicas"), h("p", { class: "muted medida" }, `No culto solene entram Salmos e Hinos marcados como ${nomes(r.soleneTagsHinario)} e louvores marcados como ${nomes(r.soleneTagsLouvor)}.`)),
        h("div", { class: "acoes" },
          h("button", { class: "btn", onclick: compartilharLouvores }, icone("compartilhar"), "Compartilhar louvores"),
          h("button", { class: "btn", onclick: baixarMusicasPDF }, icone("baixar"), "Tocadas (PDF)"),
          modoIntegrante() ? null : h("button", { class: "btn", onclick: importarMusicas }, icone("importar"), "Importar"),
          modoIntegrante() ? null : h("button", { class: "btn primario", onclick: () => editarMusica(null) }, icone("mais"), "Música"))),
      h("div", { class: "busca" }, icone("busca"), h("input", { type: "search", id: "busca-musicas", placeholder: "Número, título ou trecho da letra", "aria-label": "Buscar músicas", value: ui.busca, oninput: (e) => { ui.busca = e.target.value; desenhar(); } })),
      h("div", { class: "rolagem-x", role: "group", "aria-label": "Filtrar por tipo" }, FILTROS.map((f) => h("button", { class: "chip", "aria-pressed": String(ui.filtro === f.id), onclick: () => { ui.filtro = f.id; render(); } }, f.nome, h("span", { class: "conta" }, String(state.musicas.filter(f.fn).length))))),
      h("div", { class: "rolagem-x", role: "group", "aria-label": "Filtrar pelo uso" }, FILTROS_USO.slice(1).map((f) => {
        const conta = state.musicas.filter((m) => (FILTROS.find((x) => x.id === ui.filtro) || FILTROS[0]).fn(m) && f.fn(usos[m.id] || SEM_USO)).length;
        return h("button", { class: "chip chip-uso", "aria-pressed": String(ui.uso === f.id), onclick: () => { ui.uso = ui.uso === f.id ? "todas" : f.id; render(); } }, icone("relogio"), f.nome, h("span", { class: "conta" }, String(conta)));
      })),
      h("div", { class: "contador" }, contagem,
        h("label", { class: "filtro-tema" }, h("span", { class: "sr" }, "Ordenar"),
          h("select", { id: "ordem-musicas", "aria-label": "Ordenar", onchange: (e) => { ui.ordemMusicas = e.target.value; desenhar(); } },
            [["padrao", "Ordem: tipo e número"], ["az", "Ordem: A–Z"], ["descanso", "Mais tempo sem tocar"], ["recentes", "Tocadas por último"], ["mais", "Mais tocadas (90 dias)"]]
              .map(([v, t]) => h("option", { value: v, selected: ui.ordemMusicas === v || null }, t)))),
        h("label", { class: "filtro-tema" }, h("span", { class: "sr" }, "Assunto do hinário"),
          h("select", { id: "filtro-tema", "aria-label": "Assunto do hinário", onchange: (e) => { ui.tema = e.target.value; if (ui.tema && ui.filtro === "louvor") ui.filtro = "todas"; render(); } },
            h("option", { value: "" }, "Todos os assuntos"),
            E.TEMAS_HINARIO.map((t) => {
              const conta = (id) => state.musicas.filter((m) => E.hinoNoAssunto(m, id)).length;
              const n = conta(t.id);
              if (!n) return null;
              const opcao = (id, nome, k) => h("option", { value: id, selected: ui.tema === id || null }, `${nome} (${k})`);
              if (!t.subtemas.length) return opcao(t.id, t.nome, n);
              return h("optgroup", { label: t.nome }, opcao(t.id, `Todo o tema ${t.nome}`, n),
                t.subtemas.map((st) => { const k = conta(st.id); return k ? opcao(st.id, st.nome, k) : null; }));
            })))),
      lista);
  }

  /* ------------------------------------------------- lista de louvores */

  const PERIODOS_LOUVORES = [{ dias: 30, nome: "Último mês" }, { dias: 60, nome: "2 meses" }, { dias: 90, nome: "3 meses" }];
  const nomePeriodo = (dias) => ({ 30: "no último mês", 60: "nos últimos 2 meses", 90: "nos últimos 3 meses" }[dias] || `nos últimos ${dias} dias`);

  function linkLouvores(dias) {
    const base = (state.igreja && state.igreja.link) || `${location.origin}${location.pathname}`;
    return `${base.replace(/\/?$/, "/").replace(/\/index\.html\/$/, "/")}#louvores?dias=${dias}`;
  }

  /** Abre o compartilhamento do celular ou o WhatsApp; sem nenhum dos dois, copia. */
  async function compartilharTexto(texto, alvo) {
    if (navigator.share && celular()) {
      try { await navigator.share({ text: texto }); } catch (e) { if (e && e.name !== "AbortError") copiar(texto, alvo); }
      return;
    }
    const janela = window.open(`https://wa.me/?text=${encodeURIComponent(texto)}`, "_blank", "noopener");
    if (!janela) copiar(texto, alvo);
  }

  /** Lista dos louvores (sem os Salmos e Hinos) para quem não usa o app: aberta pelo link, sem os menus. */
  function telaLouvores() {
    const dias = ui.louvoresDias;
    const lista = E.listaLouvores(state, hoje(), dias);
    const tocados = lista.filter((x) => x.tocadas.length);
    const igreja = (state.igreja && state.igreja.nome) || "";
    const FILTROS = [
      { id: "todos", nome: "Todos", fn: () => true },
      { id: "tocados", nome: "Tocados", fn: (x) => x.tocadas.length > 0 },
      { id: "nao", nome: "Não tocados", fn: (x) => !x.tocadas.length },
    ];
    const caixa = h("div", { class: "cartao recorte" });
    const contagem = h("p", { class: "small muted", "aria-live": "polite" });
    const desenhar = () => {
      const f = FILTROS.find((x) => x.id === ui.louvoresFiltro) || FILTROS[0];
      const q = E.normalizar(ui.louvoresBusca);
      const itens = lista.filter(f.fn).filter((x) => !q || E.normalizar(`${x.musica.titulo} ${x.musica.autor}`).includes(q));
      contagem.textContent = `${itens.length} de ${lista.length} louvores`;
      caixa.replaceChildren(itens.length ? h("ul", { class: "lista" }, itens.map((x) => {
        const m = x.musica;
        const n = x.tocadas.length;
        const quando = n
          ? `tocado ${n > 1 ? `${n} vezes · ` : "em "}${n > 1 ? `última em ${E.formatarData(x.tocadas[n - 1], "curta")}` : E.formatarData(x.tocadas[0], "curta")}`
          : x.ultima ? `última vez em ${E.formatarData(x.ultima, "curta")}` : "sem registro de quando foi tocado";
        return h("li", {}, h("div", { class: "linha" },
          h("span", { class: `marcador louvor${n ? " tocado" : ""}`, "aria-hidden": "true" }, icone(n ? "ok" : "musica")),
          h("span", {},
            h("span", { class: "titulo" }, m.titulo), h("br"),
            h("span", { class: "sub" }, [m.autor, m.tom ? `tom ${m.tom}` : "", quando, x.proxima ? `programado para ${E.formatarData(x.proxima, "curta")}` : ""].filter(Boolean).join(" · "))),
          h("span", { class: "linha-icone" },
            n ? h("span", { class: "selo ok" }, "Tocado") : null,
            m.link ? h("a", { class: "btn icone", href: m.link, target: "_blank", rel: "noopener", "aria-label": `Ouvir ${m.titulo} no YouTube` }, icone("play")) : null,
            h("button", { class: "btn icone tonal", "aria-label": `Pôr ${m.titulo} na escala`, title: "Pôr na escala", onclick: () => porNaEscala(m) }, icone("mais")))));
      })) : h("div", { class: "estado-vazio sem-borda" }, h("p", {}, lista.length ? "Nenhum louvor com essa busca ou filtro." : "Nenhum louvor no repertório ainda.")));
    };
    desenhar();
    const mudarPeriodo = (d) => {
      ui.louvoresDias = d;
      try { history.replaceState(null, "", `#louvores?dias=${d}`); } catch (e) { /* sem histórico */ }
      render();
    };
    const voltar = ui.coordena ? h("button", { class: "btn texto", onclick: () => irPara("musicas") }, "Voltar ao app") : null;
    return h("div", { class: "tela" },
      h("div", { class: "cabecalho" },
        h("div", {}, h("h1", {}, "Louvores"), h("p", { class: "muted" }, `${igreja ? `${igreja} · ` : ""}${lista.length} louvores · ${tocados.length} tocados ${nomePeriodo(dias)}`)),
        h("div", { class: "acoes" }, h("button", { class: "btn", onclick: () => compartilharLouvores() }, icone("compartilhar"), "Compartilhar"), voltar)),
      h("div", { class: "segmentado pilha", role: "group", "aria-label": "Período das marcações" },
        PERIODOS_LOUVORES.map((p) => h("button", { "aria-pressed": String(p.dias === dias), onclick: () => mudarPeriodo(p.dias) }, p.nome))),
      h("div", { class: "busca" }, icone("busca"), h("input", { type: "search", id: "busca-louvores", placeholder: "Buscar louvor ou autor", "aria-label": "Buscar louvores", value: ui.louvoresBusca, oninput: (e) => { ui.louvoresBusca = e.target.value; desenhar(); } })),
      h("div", { class: "rolagem-x", role: "group", "aria-label": "Filtrar" }, FILTROS.map((f) => h("button", { class: "chip", "aria-pressed": String(ui.louvoresFiltro === f.id), onclick: () => { ui.louvoresFiltro = f.id; render(); } }, f.nome, h("span", { class: "conta" }, String(lista.filter(f.fn).length))))),
      h("div", { class: "contador" }, contagem, h("span", { class: "small muted linha-icone em-linha" }, icone("mais"), "põe o louvor na escala (o fim de semana aparece primeiro)")),
      caixa,
      h("p", { class: "small muted" }, `✓ Tocado = entrou em algum culto ${nomePeriodo(dias)} (${E.formatarData(E.somarDias(hoje(), -dias + 1), "curta")} a ${E.formatarData(hoje(), "curta")}). Os Salmos e Hinos não entram nesta lista.`));
  }

  /** Escolhe o culto (o do fim de semana primeiro) e põe a música na escala. */
  function porNaEscala(m) {
    const cultos = E.cultosParaAdicionar(state, hoje()).filter((x) => x.culto.data <= E.somarDias(hoje(), 35));
    if (!cultos.length) return avisar("Não há escala com cultos pela frente. Crie a escala do próximo período primeiro.");
    const proximoFds = cultos.find((x) => x.fimDeSemana);
    // O "fim de semana" é o sábado e o domingo do primeiro fim de semana que vem.
    const doFds = (x) => proximoFds && x.fimDeSemana && Math.abs(E.diasEntre(x.culto.data, proximoFds.culto.data)) <= 1;
    const op = (x) => {
      const ja = [x.culto, ...x.junto].some((c) => c.musicas.some((v) => v.id === m.id));
      const fora = x.solene && !E.aptaSolene(state, m);
      const livre = x.culto.musicas.some((v) => v.tipo === m.tipo && !v.id);
      return {
        id: `${x.escala.id}|${x.ci}`,
        rotulo: `${E.formatarData(x.culto.data, "dia")} · ${[x.culto, ...x.junto].map((c) => c.nome).filter((n, i, a) => a.indexOf(n) === i).join(" e ")}`,
        direita: [x.culto, ...x.junto].map((c) => horaCurta(c.hora)).join(" e "),
        meta: ja ? h("span", { class: "ruim" }, "já está neste culto")
          : fora ? h("span", { class: "ruim" }, "fora da orientação do culto solene")
          : livre ? "vai na vaga de louvor livre" : `entra como mais um ${E.nomeTipo(m.tipo).toLowerCase()}`,
      };
    };
    escolher({
      titulo: "Pôr na escala",
      sub: `${E.rotuloMusica(m)} · escolha o culto`,
      grupos: [
        { titulo: "Próximo fim de semana", itens: cultos.filter(doFds).map(op) },
        { titulo: "Outros cultos", itens: cultos.filter((x) => !doFds(x)).map(op) },
      ],
      aoEscolher: (id) => {
        const x = cultos.find((c) => `${c.escala.id}|${c.ci}` === id);
        if (!x) return;
        if ([x.culto, ...x.junto].some((c) => c.musicas.some((v) => v.id === m.id))) return avisar(`${m.titulo} já está nesse culto.`);
        const onde = `${E.formatarData(x.culto.data, "dia")} · ${x.culto.nome}${x.junto.length ? " (e à noite)" : ""}`;
        const aviso = x.solene && !E.aptaSolene(state, m) ? " Atenção: não segue a orientação do culto solene." : "";
        comDesfazer(`${m.titulo} entrou na escala: ${onde}.${aviso}`, () => E.adicionarMusicaAoCulto(state, x.escala, x.ci, m.id));
      },
    });
  }

  /** Link (ou texto) da lista de louvores para mandar a quem não usa o app. */
  function compartilharLouvores() {
    let dias = ui.louvoresDias;
    const campo = h("input", { type: "text", id: "link-louvores", readonly: true, "aria-label": "Link da lista de louvores", onfocus: (e) => e.target.select() });
    const grupo = h("div", { class: "segmentado pilha", role: "group", "aria-label": "Marcar os tocados" });
    const desenhar = () => {
      campo.value = linkLouvores(dias);
      grupo.replaceChildren(...PERIODOS_LOUVORES.map((p) => h("button", { "aria-pressed": String(p.dias === dias), onclick: () => { dias = p.dias; desenhar(); } }, p.nome)));
    };
    desenhar();
    const mensagem = () => [
      `*Louvores do ministério${state.igreja && state.igreja.nome ? ` · ${state.igreja.nome}` : ""}*`,
      `A lista dos nossos louvores, com os tocados ${nomePeriodo(dias)} marcados:`,
      linkLouvores(dias),
    ].join("\n");
    painel({
      titulo: "Compartilhar louvores",
      sub: "Só os louvores (sem os Salmos e Hinos). Quem abrir o link vê a lista, sem os menus do app.",
      corpo: [
        h("div", { class: "campo" }, "Marcar os tocados", grupo),
        h("label", { class: "campo" }, "Link da lista", campo),
        h("div", { class: "acoes" },
          h("button", { class: "btn", onclick: () => copiar(linkLouvores(dias), campo) }, icone("copiar"), "Copiar link"),
          h("button", { class: "btn", onclick: () => { fecharAtual(true); ui.louvoresDias = dias; irPara("louvores"); } }, icone("lista"), "Abrir a lista")),
        h("p", { class: "small muted" }, "Prefere mandar a lista escrita? \"Enviar a lista em texto\" manda todos os louvores, com ✅ nos tocados."),
      ],
      rodape: () => [
        h("button", { class: "btn", onclick: () => compartilharTexto(E.textoListaLouvores(state, hoje(), dias, { link: linkLouvores(dias) }), campo) }, icone("lista"), "Enviar a lista em texto"),
        h("button", { class: "btn zap", onclick: () => compartilharTexto(mensagem(), campo) }, icone("whatsapp"), "Enviar o link"),
      ],
      foco: "footer .btn.zap",
    });
  }

  /* ------------------------------------------------------- guia visual */

  // Tokens mostrados no guia, na ordem em que aparecem em index.html.
  const GUIA_CORES = [
    ["Marca", ["navy", "navy-2", "azul", "azul-forte", "azul-suave", "azul-linha", "dourado", "dourado-suave", "dourado-tinta"]],
    ["Superfícies e linhas", ["bg", "surface", "surface-2", "surface-3", "line", "line-2"]],
    ["Texto", ["ink", "ink-2", "muted"]],
    ["Estados", ["ok", "ok-suave", "alerta", "alerta-suave", "erro", "erro-suave", "espera", "espera-suave"]],
    ["Sobre cor e destaques", ["sobre-cor", "ativo", "sobre-navy", "zap", "zap-forte"]],
    ["Funções", ["funcao-voz", "funcao-violao", "funcao-guitarra", "funcao-baixo", "funcao-teclado", "funcao-bateria"]],
    ["Avatares", ["avatar-1", "avatar-2", "avatar-3", "avatar-4", "avatar-5", "avatar-6"]],
  ];
  const GUIA_TEXTO = [["t-3xs", "rótulos em caixa-alta"], ["t-2xs", "rótulos pequenos"], ["t-xs", "legendas"], ["t-sm", "texto secundário, botões pequenos"], ["t-md", "texto corrido"], ["t-lg", "títulos de cartão"], ["t-xl", "títulos de seção"], ["t-2xl", "destaques"], ["t-3xl", "título da tela"], ["t-campo", "campos (16 px: o iPhone não dá zoom)"]];
  const GUIA_ESPACO = ["e-05", "e-1", "e-15", "e-2", "e-25", "e-3", "e-35", "e-4", "e-5", "e-6", "e-8"];

  /** Guia visual (#guia): os tokens e os componentes com o CSS de verdade, nos dois temas. */
  function telaGuia() {
    const valor = (t) => getComputedStyle(document.documentElement).getPropertyValue(`--${t}`).trim();
    const secao = (titulo, sub, ...corpo) => h("section", { class: "cartao secao guia-secao" }, h("h2", {}, titulo), sub ? h("p", { class: "small muted" }, sub) : null, ...corpo);
    const exemplo = (nome, uso, ...itens) => h("div", { class: "guia-exemplo" }, h("div", { class: "guia-rotulo" }, h("b", {}, nome), uso ? h("span", { class: "small muted" }, uso) : null), h("div", { class: "guia-itens" }, ...itens));
    const vaga = (txt, attrs, comAvatar) => h("span", Object.assign({ class: "pessoa leitura" }, attrs), comAvatar ? avatar({ id: txt, nome: txt }) : null, txt);
    const campoComErro = h("input", { type: "text", id: "guia-campo-erro", value: "", "aria-invalid": "true", "aria-describedby": "guia-campo-erro-msg" });
    return h("div", { class: "tela" },
      h("div", { class: "cabecalho" },
        h("div", {}, h("h1", {}, "Guia visual"), h("p", { class: "muted medida" }, "O design system da Escala do Louvor: os tokens (cores, textos, espaços) e os componentes, desenhados com o próprio estilo do app. Troque o tema em Ajustes para ver a versão escura.")),
        h("button", { class: "btn texto", onclick: () => irPara("ajustes") }, "Voltar aos ajustes")),

      secao("Cores", "Use sempre o token (var(--nome)), nunca o código da cor. O tema escuro troca os valores sozinho.",
        GUIA_CORES.map(([grupo, tokens]) => h("div", { class: "pilha pilha-2" }, h("span", { class: "rotulo" }, grupo),
          h("div", { class: "guia-cores" }, tokens.map((t) => h("div", { class: "guia-cor" },
            h("span", { class: "guia-amostra", style: `background:var(--${t})` }),
            h("b", {}, `--${t}`), h("span", { class: "small muted num" }, valor(t)))))))),

      secao("Tipografia", "Títulos em Plus Jakarta Sans (--f-titulo), texto em Inter (--f-texto).",
        h("div", { class: "pilha pilha-2" }, GUIA_TEXTO.map(([t, uso]) => h("div", { class: "guia-texto" },
          h("span", { style: `font-size:var(--${t})` }, "Escala do Louvor"), h("span", { class: "small muted" }, `--${t} · ${valor(t)} · ${uso}`))))),

      secao("Espaçamento", "Passos de 4 px; os meios-passos (2, 6, 10 e 14 px) só dentro de componentes pequenos.",
        h("div", { class: "pilha pilha-1" }, GUIA_ESPACO.map((t) => h("div", { class: "guia-espaco" },
          h("span", { class: "guia-barra", style: `width:var(--${t})` }), h("span", { class: "small num" }, `--${t} · ${valor(t)}`))))),

      secao("Cantos, sombras e alturas", null,
        h("div", { class: "guia-cores" },
          ["r-xs", "r-sm", "r-md", "r-lg", "r-xl", "r-full"].map((t) => h("div", { class: "guia-cor" }, h("span", { class: "guia-amostra guia-canto", style: `border-radius:var(--${t})` }), h("b", {}, `--${t}`), h("span", { class: "small muted num" }, valor(t)))),
          ["sombra-1", "sombra-2", "sombra-3"].map((t) => h("div", { class: "guia-cor" }, h("span", { class: "guia-amostra guia-sombra", style: `box-shadow:var(--${t})` }), h("b", {}, `--${t}`), h("span", { class: "small muted" }, { "sombra-1": "cartões", "sombra-2": "item em destaque", "sombra-3": "painéis e avisos" }[t])))),
        h("div", { class: "guia-itens" }, ["toque-sm", "toque", "toque-lg"].map((t) => h("span", { class: "guia-toque", style: `min-height:var(--${t})` }, `--${t} · ${valor(t)}`))),
        h("p", { class: "small muted" }, "Alvos de toque: 44 px no padrão; 40 px só em listas densas e dentro de cartões; 52 px para a ação principal.")),

      secao("Botões", "Um botão primário por tela ou painel. Verde só para o WhatsApp; vermelho só para excluir.",
        exemplo(".btn.primario", "ação principal", h("button", { class: "btn primario" }, icone("mais"), "Nova escala")),
        exemplo(".btn", "ação comum", h("button", { class: "btn" }, icone("importar"), "Importar")),
        exemplo(".btn.tonal", "ação de apoio", h("button", { class: "btn tonal" }, icone("certo"), "Minha disponibilidade")),
        exemplo(".btn.texto", "ação leve, links", h("button", { class: "btn texto" }, "Ver agenda")),
        exemplo(".btn.perigo", "excluir", h("button", { class: "btn perigo" }, icone("lixo"), "Excluir")),
        exemplo(".btn.zap", "enviar no WhatsApp", h("button", { class: "btn zap" }, icone("whatsapp"), "Enviar no WhatsApp")),
        exemplo("Modificadores", ".mini (40 px), .icone (quadrado, com aria-label), .largo (100%); desativado com disabled",
          h("button", { class: "btn texto mini" }, icone("mais"), "Pessoa"), h("button", { class: "btn icone", "aria-label": "Opções" }, icone("opcoes")), h("button", { class: "btn", disabled: true }, "Desativado"))),

      secao("Selos e filtros", null,
        exemplo(".selo", "estado curto: ok · alerta · erro · neutro · info · solene",
          h("span", { class: "selo ok" }, "Publicada"), h("span", { class: "selo alerta" }, "Aviso"), h("span", { class: "selo erro" }, "2 a resolver"),
          h("span", { class: "selo neutro" }, "Rascunho"), h("span", { class: "selo info" }, "Hoje"), h("span", { class: "selo solene" }, "Culto solene")),
        exemplo(".selo.funcao-selo", "função, com o ícone do instrumento", ...["vocal", "violao", "teclado"].map((f) => h("span", { class: "selo funcao-selo", "data-funcao": visualDaFuncao(f).cor }, icone(visualDaFuncao(f).icone), E.nomeFuncao(state, f) || f))),
        exemplo(".chip", "filtro; aria-pressed marca o ativo", h("button", { class: "chip", "aria-pressed": "true" }, "Todos", h("span", { class: "conta" }, "93")), h("button", { class: "chip", "aria-pressed": "false" }, "Tocados", h("span", { class: "conta" }, "12")), h("span", { class: "chip apoio" }, "Violão · apoio")),
        exemplo(".segmentado", "escolha entre 2 ou 3 opções", h("div", { class: "segmentado", role: "group", "aria-label": "Exemplo" }, h("button", { "aria-pressed": "true" }, "Mês"), h("button", { "aria-pressed": "false" }, "Lista")))),

      secao("Vagas da escala", "A cor diz o estado; erro e aviso também têm o ícone ⚠ (não dependem só da cor).",
        exemplo("Preenchida", null, vaga("Valdeci Junior", {}, true)),
        exemplo("Fixada à mão", "alfinete: não muda ao sortear de novo", h("span", { class: "pessoa leitura" }, avatar({ id: "jeferson", nome: "Jeferson" }), "Jeferson", icone("pino"))),
        exemplo("Aguardando", "data-nivel=espera · ninguém marcou \"posso\" ainda", vaga("aguardando", { class: "pessoa leitura vazia", "data-nivel": "espera" })),
        exemplo("A definir", "vaga vazia sem a regra \"só quem pode\"", vaga("a definir", { class: "pessoa leitura vazia", "data-nivel": "erro" })),
        exemplo("Com aviso", "data-nivel=alerta ou erro", h("span", { class: "pessoa leitura", "data-nivel": "alerta" }, avatar({ id: "jeferson", nome: "Jeferson" }), "Jeferson", h("span", { class: "aviso-i" }, icone("alerta"))))),

      secao("Formulários e mensagens", null,
        exemplo(".campo", "rótulo em cima, ajuda embaixo", h("label", { class: "campo cresce" }, "Nome", h("span", { class: "ajuda" }, "Como aparece na escala."), h("input", { type: "text", value: "Jerlandia" }))),
        exemplo("Campo com erro", "aria-invalid + mensagem ligada por aria-describedby", h("label", { class: "campo cresce" }, "Título", campoComErro, h("span", { class: "erro-campo", id: "guia-campo-erro-msg" }, icone("alerta"), "Escreva o título ou o número."))),
        exemplo(".interruptor", "liga/desliga com efeito imediato", h("label", { class: "interruptor cresce" }, h("span", {}, "No rodízio", h("small", {}, "Desligue para pausar sem apagar")), h("input", { type: "checkbox", role: "switch", checked: true }))),
        exemplo(".faixa", "aviso no topo da tela: alerta · erro · info",
          h("div", { class: "faixa alerta cresce" }, icone("alerta"), h("span", {}, "2 itens ainda estão a definir.")),
          h("div", { class: "faixa info cresce" }, icone("arquivo"), h("span", {}, "Escala cumprida."))),
        exemplo("Aviso de rodapé", "confirma o que aconteceu; pode ter uma ação (Desfazer)", h("button", { class: "btn", onclick: () => avisar("Exemplo de aviso.", { rotulo: "Desfazer", fazer: () => avisar("Desfeito.") }) }, "Mostrar um aviso")),
        exemplo(".estado-vazio", "tela ou lista sem conteúdo, com a próxima ação", h("div", { class: "estado-vazio cresce" }, h("span", { class: "estado-vazio-icone" }, icone("escala")), h("h2", {}, "Nenhuma escala ainda"), h("button", { class: "btn primario" }, icone("mais"), "Criar escala")))),

      h("p", { class: "small muted" }, "Regras: cores, textos, espaços, cantos e alturas vêm dos tokens no começo de index.html; layout repetido usa os utilitários (.pilha, .grade-campos, .linha-icone, .a-esquerda…); style no código só para valores calculados (ex.: largura de uma barra)."));
  }

  /* ------------------------------------------------------------ letras */

  // letras-sh.js (≈60 KB) só é baixado quando alguém abre a tela de músicas ou uma letra.
  let letrasPedidas = null;
  function carregarLetras() {
    if (window.EscalaLetras) return Promise.resolve(window.EscalaLetras);
    if (!letrasPedidas) {
      letrasPedidas = new Promise((ok, falha) => {
        const tag = document.createElement("script");
        const versao = (document.querySelector('script[src*="app.js"]') || {}).src || "";
        tag.src = `letras-sh.js${versao.includes("?") ? versao.slice(versao.indexOf("?")) : ""}`;
        tag.onload = () => ok(window.EscalaLetras || {});
        tag.onerror = () => { letrasPedidas = null; falha(new Error("sem letras")); };
        document.head.append(tag);
      });
    }
    return letrasPedidas;
  }
  /** "Jesus Cristo › Nascimento" para hinos; vazio para louvores. */
  function assuntoDe(m) {
    const st = E.subtemaDoHino(m);
    if (st) return `${st.tema.nome} › ${st.nome}`;
    const t = E.temaDoHino(m);
    return t ? t.nome : "";
  }
  const letraDe = (m) => (!m ? null : m.letra ? m.letra : m.tipo === "hino" && window.EscalaLetras ? window.EscalaLetras[String(m.numero)] || null : null);

  const CHAVE_FONTE = "escala-louvor:fonte-ensaio";

  /**
   * Modo ensaio: as músicas do culto em sequência, letra grande em fundo escuro, A−/A+ (lembrado neste
   * aparelho), anterior e próxima (também pelas setas do teclado).
   */
  async function modoEnsaio(escala, culto, inicio) {
    const fonte = E.liderMusical(escala, culto) || culto;
    const itens = (fonte.musicas || []).map((m, k) => ({ m: porId(state.musicas, m.id), momento: E.momentoDaMusica(fonte, k) })).filter((x) => x.m);
    if (!itens.length) return avisar("Este culto ainda não tem músicas.");
    if (itens.some((x) => x.m.tipo === "hino")) { try { await carregarLetras(); } catch (e) { /* mostra sem letra */ } }
    let i = Math.min(Math.max(0, inicio || 0), itens.length - 1);
    let tam = 20;
    try { tam = Number(localStorage.getItem(CHAVE_FONTE)) || 20; } catch (e) { /* sem armazenamento */ }
    if (fecharAtual) fecharAtual(true);
    const camada = document.getElementById("camada");
    const anterior = document.activeElement;
    const caixa = h("div", { class: "ensaio", role: "dialog", "aria-modal": "true", "aria-label": `Modo ensaio · ${culto.nome}` });
    const fechar = () => { camada.replaceChildren(); document.removeEventListener("keydown", tecla); fecharAtual = null; if (anterior && anterior.isConnected) anterior.focus(); };
    const tecla = (e) => {
      if (e.key === "Escape") fechar();
      else if (e.key === "ArrowRight" && i < itens.length - 1) { i++; desenhar(); }
      else if (e.key === "ArrowLeft" && i > 0) { i--; desenhar(); }
    };
    const mudarTam = (d) => { tam = Math.min(32, Math.max(16, tam + d)); try { localStorage.setItem(CHAVE_FONTE, String(tam)); } catch (e) { /* */ } desenhar(); };
    const desenhar = () => {
      const { m, momento } = itens[i];
      const letra = letraDe(m);
      caixa.style.setProperty("--fs-ensaio", `${tam}px`);
      caixa.replaceChildren(
        h("div", { class: "ensaio-topo" },
          h("button", { class: "btn-ensaio", onclick: fechar }, icone("esq"), "Sair"),
          h("span", { class: "ensaio-tam" },
            h("button", { class: "btn-ensaio", "aria-label": "Diminuir a letra", disabled: tam <= 16 || null, onclick: () => mudarTam(-2) }, "A−"),
            h("button", { class: "btn-ensaio", "aria-label": "Aumentar a letra", disabled: tam >= 32 || null, onclick: () => mudarTam(2) }, "A+"))),
        h("div", { class: "ensaio-corpo" },
          h("p", { class: "ensaio-momento" }, `${momento && momento.nome ? `${momento.nome} · ` : ""}${i + 1} de ${itens.length}`),
          h("h2", {}, E.rotuloMusica(m)),
          h("p", { class: "ensaio-sub" }, [m.autor, m.tom ? `Tom: ${m.tom}` : ""].filter(Boolean).join(" · ")),
          letra ? h("pre", { class: "ensaio-letra" }, letra)
            : h("p", { class: "ensaio-sub" }, m.tipo === "hino" ? "A letra deste hino não está na coletânea." : "A letra deste louvor ainda não foi cadastrada. A liderança pode colar em Músicas › editar.")),
        h("div", { class: "ensaio-base" },
          h("button", { class: "btn-ensaio", disabled: i === 0 || null, onclick: () => { i--; desenhar(); } }, icone("esq"), "Anterior"),
          m.link ? h("a", { class: "btn-ensaio", href: m.link, target: "_blank", rel: "noopener" }, icone("play"), "Ouvir") : h("span"),
          h("button", { class: "btn-ensaio", disabled: i === itens.length - 1 || null, onclick: () => { i++; desenhar(); } }, "Próxima", icone("dir"))));
      caixa.scrollTop = 0;
    };
    desenhar();
    camada.replaceChildren(caixa);
    document.addEventListener("keydown", tecla);
    fecharAtual = fechar;
    const primeiro = caixa.querySelector(".btn-ensaio");
    if (primeiro) primeiro.focus();
  }

  /** Texto para comparar na busca: sem acento, sem pontuação, espaços simples. */
  const paraBusca = (t) => E.normalizar(t).replace(/[^a-z0-9]+/g, " ").trim();
  const letrasBusca = new Map(); // id da música → linhas da letra prontas para comparar

  /** Linha da letra (ou duas seguidas) em que o trecho aparece, ou "". */
  function trechoDaLetra(m, qq) {
    const letra = letraDe(m);
    if (!letra) return "";
    let cache = letrasBusca.get(m.id);
    if (!cache || cache.fonte !== letra) {
      const linhas = letra.split("\n").map((l) => l.replace(/^\d+\.\s*/, "").trim()).filter(Boolean);
      cache = { fonte: letra, linhas: linhas.map((l) => ({ original: l, comparar: paraBusca(l) })), tudo: paraBusca(linhas.join(" ")) };
      letrasBusca.set(m.id, cache);
    }
    if (!cache.tudo.includes(qq)) return "";
    const ls = cache.linhas;
    for (let i = 0; i < ls.length; i++) {
      if (ls[i].comparar.includes(qq)) return ls[i].original;
      if (i + 1 < ls.length && `${ls[i].comparar} ${ls[i + 1].comparar}`.includes(qq)) return `${ls[i].original} / ${ls[i + 1].original}`;
    }
    return ls[0] ? ls[0].original : "";
  }

  async function verLetra(m) {
    let letra = letraDe(m);
    if (!letra) {
      try { await carregarLetras(); } catch (e) { return avisar("Não deu para abrir a letra agora. Confira a conexão."); }
      letra = letraDe(m);
    }
    if (!letra) return avisar("A letra deste hino não está na coletânea.");
    const tambem = E.tambemServeEm(m);
    const pre = h("pre", { class: "texto letra" }, letra);
    painel({
      titulo: E.rotuloMusica(m),
      sub: `Salmos e Hinos${assuntoDe(m) ? ` · ${assuntoDe(m)}` : ""}${tambem.length ? ` · também: ${tambem.map((x) => `${x.tema.nome} › ${x.nome}`).join(", ")}` : ""}`,
      corpo: pre,
      rodape: () => [h("button", { class: "btn", onclick: () => copiar(letra, pre) }, icone("copiar"), "Copiar letra")],
      foco: "header .btn",
    });
  }

  function seletorTags(selecionadas) {
    const caixa = h("div", { class: "chips" });
    const desenhar = () => caixa.replaceChildren(...state.tags.map((t) => h("button", {
      type: "button", class: "chip", "aria-pressed": String(selecionadas.includes(t.id)),
      onclick: () => {
        const i = selecionadas.indexOf(t.id);
        if (i >= 0) selecionadas.splice(i, 1);
        else selecionadas.push(t.id);
        desenhar();
      },
    }, t.nome)));
    desenhar();
    return caixa;
  }

  function segmentado(rotulo, opcoes, atual, aoMudar) {
    const caixa = h("div", { class: "segmentado pilha", role: "group", "aria-label": rotulo });
    caixa.append(...opcoes.map((o) => h("button", {
      type: "button", "aria-pressed": String(o.id === atual),
      onclick: (e) => { [...caixa.children].forEach((b) => b.setAttribute("aria-pressed", String(b === e.currentTarget))); aoMudar(o.id); },
    }, o.nome)));
    return caixa;
  }

  function editarMusica(original) {
    const m = original ? clone(original) : { id: E.novoId("m"), tipo: "louvor", numero: "", titulo: "", autor: "", link: "", tags: [], tom: "", ativo: true, obs: "", ultimaVez: "" };
    const set = (k) => (e) => { m[k] = e.target.type === "checkbox" ? e.target.checked : e.target.value; };
    const numero = h("label", { class: "campo", hidden: m.tipo !== "hino" || null }, "Número no hinário", h("input", { type: "text", id: "mus-numero", inputmode: "numeric", value: m.numero, oninput: set("numero") }));
    painel({
      titulo: original ? "Editar música" : "Nova música",
      corpo: [
        segmentado("Tipo", E.TIPOS_MUSICA, m.tipo, (id) => { m.tipo = id; numero.hidden = id !== "hino"; }),
        numero,
        h("label", { class: "campo" }, "Título", h("input", { type: "text", id: "mus-titulo", value: m.titulo, oninput: set("titulo") })),
        h("div", { class: "grade-campos" },
          h("label", { class: "campo" }, "Autor ou ministério", h("input", { type: "text", id: "mus-autor", value: m.autor, oninput: set("autor") })),
          h("label", { class: "campo" }, "Tom", h("input", { type: "text", id: "mus-tom", value: m.tom, placeholder: "Ex.: Ré", oninput: set("tom") }))),
        h("label", { class: "campo" }, "Link para ouvir", h("input", { type: "url", id: "mus-link", value: m.link || "", placeholder: "https://youtu.be/…", oninput: set("link") })),
        m.tipo !== "hino" ? h("label", { class: "campo" }, "Letra (opcional)", h("span", { class: "ajuda" }, "Aparece no modo ensaio. Separe as estrofes com uma linha em branco."),
          h("textarea", { id: "mus-letra", rows: 6, value: m.letra || "", oninput: set("letra") })) : null,
        original && original.tipo === "hino" && original.numero ? h("div", { class: "acoes" },
          assuntoDe(original) ? h("span", { class: "selo info" }, assuntoDe(original)) : null,
          E.tambemServeEm(original).map((x) => h("span", { class: "selo neutro", title: "Indicado no índice do hinário" }, `também: ${x.tema.nome} › ${x.nome}`)),
          h("button", { type: "button", class: "btn mini", onclick: () => verLetra(original) }, icone("livro"), "Ver letra")) : null,
        h("div", { class: "campo" }, "Etiquetas", h("span", { class: "ajuda" }, "Trinitário, cristocêntrico e doutrinário decidem se a música entra nos cultos solenes."), seletorTags(m.tags)),
        h("label", { class: "campo" }, "Última vez que foi cantada", h("span", { class: "ajuda" }, "Só se foi antes das escalas feitas aqui."), h("input", { type: "date", id: "mus-ultima", value: m.ultimaVez || "", onchange: set("ultimaVez") })),
        h("label", { class: "campo" }, "Observações", h("textarea", { id: "mus-obs", rows: 2, value: m.obs, oninput: set("obs") })),
        h("label", { class: "interruptor" }, h("span", {}, "No rodízio", h("small", {}, "Desligue para não entrar nas próximas escalas")), h("input", { type: "checkbox", role: "switch", checked: m.ativo !== false, onchange: set("ativo") })),
      ],
      rodape: (fechar) => [
        original ? h("button", { class: "btn perigo empurra", onclick: () => { fechar(true); comDesfazer("Música excluída.", () => { state.musicas = state.musicas.filter((x) => x.id !== original.id); }); } }, icone("lixo"), "Excluir") : null,
        h("button", {
          class: "btn primario", onclick: () => {
            if (!m.titulo.trim() && !String(m.numero).trim()) return erroNoCampo("#mus-titulo", "Escreva o título ou o número.");
            if (m.tipo === "louvor") m.numero = "";
            m.titulo = m.titulo.trim();
            fechar(true);
            mudou(() => { if (original) Object.assign(original, m); else state.musicas.push(m); });
            avisar(original ? "Música atualizada." : "Música adicionada.");
          },
        }, "Salvar"),
      ],
      foco: "#mus-titulo",
    });
  }

  function importarMusicas() {
    const padrao = { tipo: "hino", tags: [] };
    const area = h("textarea", { id: "imp-texto", rows: 7, placeholder: "Uma música por linha. Exemplos:\n245\n12 - Santo! Santo! Santo!\nLouvor; Porque Ele vive; cristocêntrico, doutrinário" });
    const previa = h("p", { class: "small muted" });
    const chave = (m) => `${m.tipo}|${m.numero}|${E.normalizar(m.titulo)}`;
    const existentes = new Set(state.musicas.map(chave));
    let novas = [];
    const atualizar = () => {
      const lidas = E.lerListaMusicas(state, area.value, padrao);
      novas = lidas.filter((m) => !existentes.has(chave(m)));
      previa.textContent = lidas.length
        ? `${novas.length} nova${novas.length === 1 ? "" : "s"}${lidas.length > novas.length ? ` · ${lidas.length - novas.length} já no repertório` : ""}${novas.length ? `: ${novas.slice(0, 4).map(E.rotuloMusica).join(", ")}${novas.length > 4 ? "…" : ""}` : ""}`
        : "Cole a lista acima.";
    };
    area.addEventListener("input", atualizar);
    atualizar();
    painel({
      titulo: "Importar músicas",
      sub: "Copie do Word, Excel, PDF ou WhatsApp e cole aqui.",
      corpo: [h("div", { class: "campo" }, "Tipo, quando a linha não disser", segmentado("Tipo das músicas", E.TIPOS_MUSICA, padrao.tipo, (id) => { padrao.tipo = id; atualizar(); })), area, previa],
      rodape: (fechar) => [h("button", {
        class: "btn primario", onclick: () => {
          if (!novas.length) return avisar("Nenhuma música nova para importar.");
          fechar(true);
          const lote = novas;
          comDesfazer(`${lote.length} músicas importadas.`, () => { state.musicas.push(...lote); });
        },
      }, "Importar")],
      foco: "#imp-texto",
    });
  }

  /* ----------------------------------------------------------- equipe */

  function descreverPessoa(p) {
    const f = (p.funcoes || []).map((x) => E.nomeFuncao(state, x)).join(", ");
    const a = (p.apoio || []).map((x) => E.nomeFuncao(state, x).toLowerCase()).join(", ");
    return [f || "sem função", a ? `apoio: ${a}` : ""].filter(Boolean).join(" · ");
  }

  function telaEquipe() {
    const ativas = state.pessoas.filter((p) => p.ativo !== false);
    const pessoas = [...state.pessoas].sort((a, b) => (a.ativo === false) - (b.ativo === false) || a.nome.localeCompare(b.nome, "pt-BR"));
    const escala = porId(state.escalas, ui.escalaId);
    const vezes = {};
    if (escala) for (const l of E.resumoPessoas(state, escala)) vezes[l.pessoa.id] = l.total;
    const periodo = pedidoAtual();
    const respondeu = (p) => (state.respostas || []).some((r) => r.id === E.idResposta(p.id, periodo.inicio));
    const datasFora = (p) => (p.indisponivel || []).filter((x) => (x.split("..")[1] || x) >= hoje()).length;
    const SITUACOES = [
      { id: "todos", nome: "Todas as situações", fn: () => true },
      { id: "responderam", nome: "Mandaram a disponibilidade", fn: (p) => p.ativo !== false && respondeu(p) },
      { id: "faltam", nome: "Não mandaram a disponibilidade", fn: (p) => p.ativo !== false && !respondeu(p) },
      { id: "fora", nome: "Com datas em que não podem", fn: (p) => datasFora(p) > 0 },
      { id: "pausados", nome: "Pausados (fora do rodízio)", fn: (p) => p.ativo === false },
    ];
    const situacao = SITUACOES.find((x) => x.id === ui.equipeSituacao) || SITUACOES[0];
    const filtradas = pessoas.filter((p) => fazFuncao(p, ui.equipeFuncao) && situacao.fn(p));
    return h("div", { class: "tela" },
      h("div", { class: "cabecalho" },
        h("div", {}, h("h1", {}, "Equipe"), h("p", { class: "muted" }, `${ativas.length} pessoas no rodízio`)),
        h("button", { class: "btn primario", onclick: () => editarPessoa(null) }, icone("pessoaMais"), "Pessoa")),
      h("section", { "aria-label": "Titulares por função" }, h("div", { class: "cobertura" }, state.funcoes.map((f) => {
        const n = ativas.filter((p) => (p.funcoes || []).includes(f.id)).length;
        const a = ativas.filter((p) => (p.apoio || []).includes(f.id)).length;
        return h("div", { class: n ? null : "falta" }, h("div", { style: "display:flex;align-items:center;justify-content:space-between;gap:var(--e-2)" }, h("b", {}, String(n)), seloFuncao(f.id)), h("span", {}, `${f.nome}${a ? ` · +${a} apoio` : ""}${n ? "" : " · sem titular"}`));
      }))),
      pessoas.length ? filtroFuncoes(pessoas.filter(situacao.fn), ui.equipeFuncao, (id) => { ui.equipeFuncao = id; render(); }) : null,
      pessoas.length ? h("div", { class: "contador" },
        h("p", { class: "small muted", "aria-live": "polite" }, `${filtradas.length} de ${pessoas.length} pessoas`),
        h("label", { class: "filtro-tema" }, h("span", { class: "sr" }, "Situação"),
          h("select", { id: "filtro-situacao", "aria-label": "Situação", onchange: (e) => { ui.equipeSituacao = e.target.value; render(); } },
            SITUACOES.map((x) => h("option", { value: x.id, selected: x === situacao || null }, `${x.nome} (${pessoas.filter((p) => fazFuncao(p, ui.equipeFuncao) && x.fn(p)).length})`))))) : null,
      pessoas.length && !filtradas.length ? h("div", { class: "estado-vazio" }, h("p", {}, "Ninguém com esse filtro."), h("button", { class: "btn", onclick: () => { ui.equipeFuncao = ""; ui.equipeSituacao = "todos"; render(); } }, "Limpar filtros")) : null,
      filtradas.length ? h("div", { class: "equipe-grade" }, filtradas.map((p) => {
        const datas = (p.indisponivel || []).filter((x) => (x.split("..")[1] || x) >= hoje()).length;
        const cultos = (p.cultos || []).map((id) => porId(state.cultos, id)).filter(Boolean);
        return h("button", { class: `pessoa-cartao${p.ativo === false ? " pausado" : ""}`, onclick: () => editarPessoa(p), "aria-label": `${p.nome}. ${descreverPessoa(p)}. Editar` },
          h("div", { class: "cab" }, avatarComFuncao(p),
            h("div", { class: "encolhe cresce" }, h("b", {}, p.nome || "Sem nome"), h("span", {}, cultos.length ? cultos.map((c) => `${E.DIAS_CURTOS[c.diaSemana]} ${c.hora}`).join(" · ") : "Serve em todos os cultos")),
            p.ativo === false ? h("span", { class: "selo neutro" }, "Pausado") : datas ? h("span", { class: "selo alerta" }, `${datas} ${datas === 1 ? "data" : "datas"} fora`) : null),
          h("div", { class: "funcoes-p" },
            (p.funcoes || []).map((f) => h("span", { class: "selo funcao-selo", "data-funcao": visualDaFuncao(f).cor }, icone(visualDaFuncao(f).icone), E.nomeFuncao(state, f))),
            (p.apoio || []).map((f) => h("span", { class: "selo neutro" }, icone(visualDaFuncao(f).icone), `${E.nomeFuncao(state, f)} · apoio`)),
            !(p.funcoes || []).length && !(p.apoio || []).length ? h("span", { class: "small muted" }, "Sem função") : null),
          h("div", { class: "pe" },
            escala ? h("span", {}, icone("escala"), `${vezes[p.id] || 0}× nesta escala`) : null,
            h("span", { style: respondeu(p) ? "color:var(--ok)" : null }, icone(respondeu(p) ? "certo" : "agenda"), respondeu(p) ? "Disponibilidade enviada" : "Não respondeu")));
      })) : pessoas.length ? null : h("div", { class: "estado-vazio" }, h("span", { class: "estado-vazio-icone" }, icone("pessoas")), h("p", {}, "Ninguém cadastrado ainda.")));
  }

  function editorDatas(lista) {
    const caixa = h("div", { class: "pilha pilha-3" });
    const desenhar = () => {
      const de = h("input", { type: "date", min: hoje() });
      const ate = h("input", { type: "date" });
      const futuras = lista.filter((x) => (x.split("..")[1] || x) >= hoje()).sort();
      caixa.replaceChildren(
        futuras.length ? h("div", { class: "chips" }, futuras.map((x) => {
          const [a, b] = x.split("..");
          return h("span", { class: "chip", style: "padding-right:var(--e-1)" }, b ? `${E.formatarData(a, "curta")} a ${E.formatarData(b, "curta")}` : E.formatarData(a, "dia"),
            h("button", { class: "btn icone", style: "width:32px;min-height:32px", "aria-label": "Tirar esta data", onclick: () => { lista.splice(lista.indexOf(x), 1); desenhar(); } }, icone("fechar")));
        })) : h("p", { class: "small muted" }, "Nenhuma data marcada."),
        h("div", { style: "display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr) auto;gap:var(--e-2);align-items:end" },
          h("label", { class: "campo" }, "De", de), h("label", { class: "campo" }, "Até (opcional)", ate),
          h("button", { class: "btn tonal", onclick: () => {
            if (!de.value) return erroNoCampo(de, "Escolha a data.");
            lista.push(ate.value && ate.value > de.value ? `${de.value}..${ate.value}` : de.value);
            desenhar();
          } }, "Marcar")));
    };
    desenhar();
    return caixa;
  }

  function editarPessoa(original) {
    const p = original ? clone(original) : { id: E.novoId("p"), nome: "", funcoes: [], apoio: [], cultos: [], indisponivel: [], ativo: true, obs: "" };
    const funcoes = h("div", { class: "chips" });
    const desenharFuncoes = () => funcoes.replaceChildren(...state.funcoes.map((f) => {
      const nivel = E.nivelFuncao(p, f.id);
      return h("button", {
        type: "button", class: `chip${nivel === "apoio" ? " apoio" : ""}`, "aria-pressed": String(nivel === "principal"),
        "aria-label": `${f.nome}: ${nivel === "principal" ? "titular" : nivel === "apoio" ? "só apoio" : "não faz"}`,
        onclick: () => {
          // não faz → titular → só apoio → não faz
          p.funcoes = p.funcoes.filter((x) => x !== f.id);
          p.apoio = p.apoio.filter((x) => x !== f.id);
          if (!nivel) p.funcoes.push(f.id);
          else if (nivel === "principal") p.apoio.push(f.id);
          desenharFuncoes();
        },
      }, nivel === "apoio" ? `${f.nome} · apoio` : f.nome);
    }));
    desenharFuncoes();
    const cultos = h("div", { class: "chips" });
    const desenharCultos = () => cultos.replaceChildren(...state.cultos.map((c) => h("button", {
      type: "button", class: "chip", "aria-pressed": String(p.cultos.includes(c.id)),
      onclick: () => { p.cultos = p.cultos.includes(c.id) ? p.cultos.filter((x) => x !== c.id) : [...p.cultos, c.id]; desenharCultos(); },
    }, `${E.DIAS_CURTOS[c.diaSemana]} ${c.hora} · ${c.nome}`)));
    desenharCultos();
    painel({
      titulo: original ? p.nome || "Pessoa" : "Nova pessoa",
      corpo: [
        h("label", { class: "campo" }, "Nome", h("input", { type: "text", id: "pes-nome", value: p.nome, autocomplete: "off", oninput: (e) => { p.nome = e.target.value; } })),
        h("div", { class: "campo" }, "O que faz no louvor", h("span", { class: "ajuda" }, "Toque uma vez: titular. Duas: só apoio (entra quando falta titular). Três: tira."), funcoes),
        h("div", { class: "campo" }, "Em quais cultos serve", h("span", { class: "ajuda" }, "Nenhum marcado: serve em todos."), cultos),
        h("div", { class: "campo" }, "Datas em que não pode", editorDatas(p.indisponivel)),
        h("label", { class: "campo" }, "Observações", h("textarea", { id: "pes-obs", rows: 2, value: p.obs || "", oninput: (e) => { p.obs = e.target.value; } })),
        h("label", { class: "interruptor" }, h("span", {}, "No rodízio", h("small", {}, "Desligue para pausar sem apagar")), h("input", { type: "checkbox", role: "switch", checked: p.ativo !== false, onchange: (e) => { p.ativo = e.target.checked; } })),
      ],
      rodape: (fechar) => [
        original ? h("button", { class: "btn perigo empurra", onclick: () => { fechar(true); comDesfazer(`${original.nome || "Pessoa"} saiu da equipe.`, () => { state.pessoas = state.pessoas.filter((x) => x.id !== original.id); }); } }, icone("lixo"), "Excluir") : null,
        h("button", {
          class: "btn primario", onclick: () => {
            if (!p.nome.trim()) return erroNoCampo("#pes-nome", "Escreva o nome.");
            p.nome = p.nome.trim();
            fechar(true);
            mudou(() => { if (original) Object.assign(original, p); else state.pessoas.push(p); });
            avisar(original ? "Dados atualizados." : `${p.nome} entrou na equipe.`);
          },
        }, "Salvar"),
      ],
      foco: original ? ".chips .chip" : "#pes-nome",
    });
  }

  /* ---------------------------------------------------------- ajustes */

  function passo(valor, min, max, aoMudar, rotulo) {
    const out = h("output", {}, String(valor));
    const menos = h("button", { type: "button", "aria-label": `Menos ${rotulo}` }, "−");
    const mais = h("button", { type: "button", "aria-label": `Mais ${rotulo}` }, "+");
    const atualizar = () => { out.textContent = String(valor); menos.disabled = valor <= min; mais.disabled = valor >= max; };
    menos.addEventListener("click", () => { valor = Math.max(min, valor - 1); atualizar(); aoMudar(valor); });
    mais.addEventListener("click", () => { valor = Math.min(max, valor + 1); atualizar(); aoMudar(valor); });
    atualizar();
    return h("span", { class: "passo", role: "group", "aria-label": rotulo }, menos, out, mais);
  }

  function telaAjustes() {
    const r = state.regras;
    const cultos = [...state.cultos].sort((a, b) => Number(a.diaSemana) - Number(b.diaSemana) || (a.hora || "").localeCompare(b.hora || ""));
    const linha = (titulo, sub, onclick, ic, direita) => h("li", {}, h("button", { class: "linha", onclick },
      h("span", { class: "icone-linha", "aria-hidden": "true" }, icone(ic || "ajustes")), h("span", {}, h("span", { class: "titulo" }, titulo), h("br"), h("span", { class: "sub" }, sub)), direita || icone("dir")));
    const grupo = (titulo, acao, ...conteudo) => h("section", { class: "grupo-ajustes" },
      h("div", { class: "cabecalho", style: "padding:0 var(--e-1);align-items:center;min-height:34px" }, h("h2", { class: "texto-md" }, titulo), acao || null), ...conteudo);
    const tagsTexto = (ts) => (ts || []).map((t) => E.nomeTag(state, t)).join(", ") || "livre";
    const tema = temaSalvo();
    const opcaoTema = (id, nome, ic) => h("button", { "aria-pressed": String(tema === id), onclick: () => { try { localStorage.setItem(CHAVE_TEMA, id); } catch (e) { /* sem armazenamento */ } aplicarTema(id); render(); } }, icone(ic), nome);
    const ios = /iphone|ipad|ipod/i.test(navigator.userAgent);
    const instalado = matchMedia("(display-mode: standalone)").matches || navigator.standalone;
    return h("div", { class: "tela" },
      h("div", { class: "cabecalho" }, h("div", {}, h("h1", {}, "Ajustes"), h("p", { class: "muted" }, "Cultos, regras de escolha das músicas, equipe e preferências do app."))),
      h("div", { class: "ajustes-grade" },
        h("div", { class: "pilha pilha-6" },
          grupo("Cultos da semana", h("button", { class: "btn texto mini", onclick: () => editarCulto(null) }, icone("mais"), "Culto"),
            h("ul", { class: "lista cartao" }, cultos.map((c) => {
              const lider = porId(state.cultos, c.acompanha);
              const m = c.musicas || {};
              const pessoas = (c.equipe || []).reduce((n, q) => n + (Number(q.qtd) || 0), 0);
              const sub = lider ? `Mesma equipe e músicas do ${lider.nome}` : `${pessoas} pessoas · ${m.hino || 0} de Salmos e Hinos · ${m.louvor || 0} louvores`;
              return h("li", {}, h("button", { class: "linha", onclick: () => editarCulto(c) },
                h("span", { class: "marcador", "aria-hidden": "true" }, E.DIAS_CURTOS[c.diaSemana]),
                h("span", {}, h("span", { class: "titulo" }, `${c.hora} · ${c.nome}`), h("br"), h("span", { class: "sub" }, sub)),
                c.ativo === false ? h("span", { class: "selo neutro" }, "Desligado") : c.solene ? h("span", { class: "selo solene" }, "Solene") : icone("dir")));
            }))),
          grupo("Escolha das músicas", null,
            h("ul", { class: "lista cartao" },
              linha("Orientação pastoral", `Culto solene · Salmos e Hinos: ${tagsTexto(r.soleneTagsHinario)} · Louvores: ${tagsTexto(r.soleneTagsLouvor)}`, editarRegras, "livro"),
              linha("Repetição", `Uma música só volta depois de ${r.intervaloMusicaSemanas || 0} semana${r.intervaloMusicaSemanas === 1 ? "" : "s"}`, editarRegras, "atualizar"),
              linha("Etiquetas", `${state.tags.length} etiquetas para marcar as músicas`, () => editarLista("Etiquetas das músicas", state.tags, "Nova etiqueta", (id) => state.musicas.some((m) => (m.tags || []).includes(id)) || (r.soleneTagsHinario || []).includes(id) || (r.soleneTagsLouvor || []).includes(id)), "filtro")))),
        h("div", { class: "pilha pilha-6" },
          grupo("Igreja e equipe", null,
            h("ul", { class: "lista cartao" },
              linha("Igreja e link da escala", `${state.igreja.nome || "—"}${state.igreja.link ? " · link cadastrado" : " · sem link"}`, editarIgreja, "igreja"),
              linha("Funções do louvor", state.funcoes.map((f) => f.nome).join(", "), () => editarLista("Funções do louvor", state.funcoes, "Nova função", (id) => state.pessoas.some((p) => (p.funcoes || []).concat(p.apoio || []).includes(id)) || state.cultos.some((c) => (c.equipe || []).some((q) => q.funcao === id))), "pessoas"),
              linha("Duas funções no mesmo culto", r.permitirAcumular ? "Permitido" : "Não permitido", editarRegras, "pessoa"))),
          grupo("Aparência", null,
            h("div", { class: "cartao secao" },
              h("div", { class: "segmentado pilha", role: "group", "aria-label": "Tema" }, opcaoTema("auto", "Automático", "auto"), opcaoTema("light", "Claro", "sol"), opcaoTema("dark", "Escuro", "lua")),
              h("p", { class: "small muted" }, "Automático segue o tema do aparelho. Vale só neste aparelho."),
              h("button", { class: "btn texto a-esquerda", onclick: () => irPara("guia") }, icone("lista"), "Guia visual: cores, textos e componentes"))),
          grupo("Dados e aplicativo", null,
            h("ul", { class: "lista cartao" },
              servidor && servidor.user.sair && (() => { try { return localStorage.getItem("escala-louvor-pin"); } catch (e) { return null; } })() ? linha("Sair da liderança", "Este aparelho volta a só marcar disponibilidade.", sairLideranca, "pessoa") : null,
              servidor && servidor.recuperar && ui.coordena ? linha("Lixeira", "O que foi apagado nos últimos 30 dias", telaLixeira, "lixeira") : null,
              linha("Backup", armazem.db ? "Salvo no servidor. Baixe uma cópia de vez em quando." : "Salvo neste aparelho. Baixe uma cópia de vez em quando.", telaBackup, "baixar"),
              instalado ? null
                : ui.instalar ? linha("Instalar o app", "Abre como aplicativo, com ícone na tela inicial", async () => { const e = ui.instalar; ui.instalar = null; e.prompt(); try { await e.userChoice; } catch (x) { /* */ } render(); }, "instalar")
                  : linha("Instalar o app", ios ? "No Safari: Compartilhar › Adicionar à Tela de Início" : "No menu do navegador: Instalar app ou Adicionar à tela inicial", () => avisar(ios ? "No Safari, toque em Compartilhar e depois em Adicionar à Tela de Início." : "Abra o menu do navegador e escolha Instalar app (ou Adicionar à tela inicial)."), "instalar"))))));
  }

  function editarCulto(original) {
    const c = original ? clone(original) : { id: E.novoId("cul"), nome: "", diaSemana: 0, hora: "19:00", semanas: [], solene: false, ativo: true, equipe: [{ funcao: (state.funcoes[0] || {}).id, qtd: 1 }], musicas: { hino: 1, louvor: 2 }, acompanha: "" };
    c.musicas = Object.assign({ hino: 0, louvor: 0 }, c.musicas);
    c.equipe = c.equipe || [];
    const SEMANAS = [[1, "1ª"], [2, "2ª"], [3, "3ª"], [4, "4ª"], [5, "5ª"], ["ultima", "Última"]];
    const equipe = h("div", { class: "pilha pilha-2" });
    const desenharEquipe = () => equipe.replaceChildren(
      ...c.equipe.map((q, i) => h("div", { style: "display:grid;grid-template-columns:minmax(0,1fr) auto auto;gap:var(--e-2);align-items:center" },
        h("select", { "aria-label": "Função", onchange: (e) => { q.funcao = e.target.value; } }, state.funcoes.map((f) => h("option", { value: f.id, selected: f.id === q.funcao || null }, f.nome))),
        passo(Number(q.qtd) || 1, 1, 8, (v) => { q.qtd = v; }, `Quantidade de ${E.nomeFuncao(state, q.funcao)}`),
        h("button", { class: "btn icone", "aria-label": "Tirar função", onclick: () => { c.equipe.splice(i, 1); desenharEquipe(); } }, icone("fechar")))),
      h("button", { class: "btn texto a-esquerda", onclick: () => { c.equipe.push({ funcao: (state.funcoes.find((f) => !c.equipe.some((q) => q.funcao === f.id)) || state.funcoes[0] || {}).id, qtd: 1 }); desenharEquipe(); } }, icone("mais"), "Função"));
    desenharEquipe();
    const semanas = h("div", { class: "chips" });
    const desenharSemanas = () => semanas.replaceChildren(...SEMANAS.map(([v, n]) => h("button", {
      type: "button", class: "chip", "aria-pressed": String((c.semanas || []).includes(v)),
      onclick: () => { c.semanas = (c.semanas || []).includes(v) ? c.semanas.filter((x) => x !== v) : [...(c.semanas || []), v]; desenharSemanas(); },
    }, n)));
    desenharSemanas();
    const lideres = state.cultos.filter((x) => x.id !== c.id && !x.acompanha);
    const proprio = h("div", { class: "pilha pilha-4", hidden: c.acompanha || null },
      h("div", { class: "campo" }, "Equipe", equipe),
      h("div", { class: "campo" }, "Músicas",
        h("div", { class: "interruptor" }, h("span", {}, "Salmos e Hinos"), passo(c.musicas.hino, 0, 6, (v) => { c.musicas.hino = v; }, "Salmos e Hinos")),
        h("div", { class: "interruptor" }, h("span", {}, "Louvores"), passo(c.musicas.louvor, 0, 8, (v) => { c.musicas.louvor = v; }, "Louvores"))));
    painel({
      titulo: original ? c.nome || "Culto" : "Novo culto",
      sub: "Mudanças valem para as próximas escalas geradas.",
      corpo: [
        h("label", { class: "campo" }, "Nome", h("input", { type: "text", id: "cul-nome", value: c.nome, placeholder: "Ex.: Culto solene", oninput: (e) => { c.nome = e.target.value; } })),
        h("div", { class: "grade-campos" },
          h("label", { class: "campo" }, "Dia", h("select", { id: "cul-dia", onchange: (e) => { c.diaSemana = Number(e.target.value); } }, E.DIAS.map((d, i) => h("option", { value: i, selected: Number(c.diaSemana) === i || null }, d)))),
          h("label", { class: "campo" }, "Hora", h("input", { type: "time", id: "cul-hora", value: c.hora || "", onchange: (e) => { c.hora = e.target.value; } }))),
        h("label", { class: "interruptor" }, h("span", {}, "Culto solene", h("small", {}, "Músicas seguem a orientação do pastor")), h("input", { type: "checkbox", role: "switch", checked: !!c.solene, onchange: (e) => { c.solene = e.target.checked; } })),
        lideres.length ? h("label", { class: "campo" }, "Mesma equipe e músicas de outro culto",
          h("span", { class: "ajuda" }, "Ex.: domingo à noite repete o culto da manhã; muda só a ordem das músicas."),
          h("select", { id: "cul-acomp", onchange: (e) => { c.acompanha = e.target.value; proprio.hidden = !!c.acompanha; } },
            h("option", { value: "" }, "Não, escala própria"),
            lideres.map((x) => h("option", { value: x.id, selected: c.acompanha === x.id || null }, `${x.nome} (${E.DIAS_CURTOS[x.diaSemana]} ${x.hora})`)))) : null,
        proprio,
        h("div", { class: "campo" }, "Semanas do mês", h("span", { class: "ajuda" }, "Nenhuma marcada: toda semana."), semanas),
        h("label", { class: "interruptor" }, h("span", {}, "Culto ativo", h("small", {}, "Desligue para não entrar nas escalas")), h("input", { type: "checkbox", role: "switch", checked: c.ativo !== false, onchange: (e) => { c.ativo = e.target.checked; } })),
      ],
      rodape: (fechar) => [
        original ? h("button", { class: "btn perigo empurra", onclick: () => {
          fechar(true);
          comDesfazer("Culto excluído. As escalas já feitas não mudam.", () => {
            state.cultos = state.cultos.filter((x) => x.id !== original.id);
            state.cultos.forEach((x) => { if (x.acompanha === original.id) x.acompanha = ""; });
          });
        } }, icone("lixo"), "Excluir") : null,
        h("button", {
          class: "btn primario", onclick: () => {
            if (!c.nome.trim()) return erroNoCampo("#cul-nome", "Escreva o nome do culto.");
            c.nome = c.nome.trim();
            const lider = porId(state.cultos, c.acompanha);
            if (lider && Number(lider.diaSemana) !== Number(c.diaSemana)) return erroNoCampo("#cul-acomp", "Para repetir outro culto, os dois precisam ser no mesmo dia da semana.");
            fechar(true);
            mudou(() => { if (original) Object.assign(original, c); else state.cultos.push(c); });
            avisar("Culto salvo. Vale para as próximas escalas.");
          },
        }, "Salvar"),
      ],
      foco: original ? "#cul-dia" : "#cul-nome",
    });
  }

  function editarRegras() {
    const r = clone(state.regras);
    r.soleneTagsHinario = r.soleneTagsHinario || [];
    r.soleneTagsLouvor = r.soleneTagsLouvor || [];
    painel({
      titulo: "Escolha das músicas",
      corpo: [
        h("p", { class: "small muted" }, "Nos cultos solenes, só entram músicas com estas etiquetas. Se faltar música apta, a escala avisa em vez de colocar uma fora da orientação."),
        h("div", { class: "campo" }, "Salmos e Hinos precisam ser", seletorTags(r.soleneTagsHinario)),
        h("div", { class: "campo" }, "Louvores precisam ser", seletorTags(r.soleneTagsLouvor)),
        h("div", { class: "interruptor" }, h("span", {}, "Semanas antes de repetir uma música", h("small", {}, "Com repertório curto, ela repete a mais antiga e avisa")), passo(r.intervaloMusicaSemanas || 0, 0, 12, (v) => { r.intervaloMusicaSemanas = v; }, "Semanas antes de repetir")),
        h("label", { class: "interruptor" }, h("span", {}, "Duas funções no mesmo culto", h("small", {}, "Ex.: tocar e cantar ao mesmo tempo")), h("input", { type: "checkbox", role: "switch", checked: !!r.permitirAcumular, onchange: (e) => { r.permitirAcumular = e.target.checked; } })),
        h("label", { class: "interruptor" }, h("span", {}, "Sortear só quem marcou \"posso\" no dia", h("small", {}, "Desligado: quem não marcou entra depois de quem confirmou")), h("input", { type: "checkbox", role: "switch", checked: r.soQuemPode !== false, onchange: (e) => { r.soQuemPode = e.target.checked; } })),
      ],
      rodape: (fechar) => [h("button", { class: "btn primario", onclick: () => { fechar(true); mudou(() => { state.regras = r; }); avisar("Ajustes salvos."); } }, "Salvar")],
      foco: ".chip",
    });
  }

  function editarLista(titulo, lista, novoNome, emUso) {
    const copia = clone(lista);
    const caixa = h("div", { class: "pilha pilha-2" });
    const desenhar = () => caixa.replaceChildren(
      ...copia.map((x, i) => h("div", { style: "display:grid;grid-template-columns:minmax(0,1fr) auto;gap:var(--e-2)" },
        h("input", { type: "text", value: x.nome, "aria-label": titulo, oninput: (e) => { x.nome = e.target.value; } }),
        h("button", { class: "btn icone", "aria-label": `Tirar ${x.nome}`, onclick: () => {
          if (lista.some((y) => y.id === x.id) && emUso(x.id)) return avisar(`"${x.nome}" está em uso e não pode sair.`);
          copia.splice(i, 1);
          desenhar();
        } }, icone("fechar")))),
      h("button", { class: "btn texto a-esquerda", onclick: () => {
        const base = E.normalizar(novoNome).replace(/\s+/g, "-");
        let id = base;
        let n = 2;
        while (porId(copia, id)) id = `${base}-${n++}`;
        copia.push({ id, nome: "" });
        desenhar();
        const campos = caixa.querySelectorAll("input");
        campos[campos.length - 1].focus();
      } }, icone("mais"), novoNome));
    desenhar();
    painel({
      titulo,
      corpo: caixa,
      rodape: (fechar) => [h("button", { class: "btn primario", onclick: () => {
        const limpos = copia.filter((x) => x.nome.trim()).map((x) => ({ ...x, nome: x.nome.trim() }));
        fechar(true);
        mudou(() => { lista.splice(0, lista.length, ...limpos); });
        avisar("Lista salva.");
      } }, "Salvar")],
      foco: "footer .btn",
    });
  }

  function editarIgreja() {
    let nome = state.igreja.nome || "";
    let link = state.igreja.link || "";
    painel({
      titulo: "Igreja e link da escala",
      corpo: [
        h("label", { class: "campo" }, "Nome da igreja", h("span", { class: "ajuda" }, "Aparece no topo e no texto do WhatsApp."), h("input", { type: "text", id: "igreja-nome", value: nome, oninput: (e) => { nome = e.target.value; } })),
        h("label", { class: "campo" }, "Link da escala para a equipe", h("span", { class: "ajuda" }, "Vai no pedido de disponibilidade."), h("input", { type: "url", id: "igreja-link", value: link, placeholder: "https://escalas.igrejacongregacionalpombal.com.br", oninput: (e) => { link = e.target.value; } })),
      ],
      rodape: (fechar) => [h("button", { class: "btn primario", onclick: () => { fechar(true); mudou(() => { state.igreja.nome = nome.trim(); state.igreja.link = link.trim(); }); } }, "Salvar")],
      foco: "#igreja-nome",
    });
  }

  async function baixarBackup() {
    const dados = JSON.stringify(state, null, 2);
    const nome = `escala-louvor-${hoje()}.json`;
    const url = URL.createObjectURL(new Blob([dados], { type: "application/json" }));
    const a = h("a", { href: url, download: nome });
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function restaurar(texto) {
    let dados;
    try {
      dados = JSON.parse(texto);
    } catch (e) {
      return avisar("Esse texto não é um backup da Escala do Louvor.");
    }
    if (!dados || typeof dados !== "object" || !(dados.cultos || dados.pessoas || dados.musicas)) return avisar("Esse arquivo não parece um backup da Escala do Louvor.");
    if (fecharAtual) fecharAtual(true);
    comDesfazer("Backup restaurado.", () => { state = E.migrar(dados, D.configuracaoBase()); ui.escalaId = null; garantirEscalaAtual(); });
  }

  /** Converte o banco do servidor (dados, escalas, respostas) no formato do app. */
  function estadoDoBanco(banco) {
    const s = {};
    const dados = (banco && banco.dados) || {};
    for (const [nome, doc] of Object.entries(dados)) {
      if (nome === "config") Object.assign(s, doc);
      else if (SECOES.includes(nome)) s[nome] = (doc && doc.itens) || [];
    }
    s.escalas = Object.values((banco && banco.escalas) || {});
    s.respostas = Object.values((banco && banco.respostas) || {});
    return s;
  }

  const NOME_COLECAO = { escalas: "Escala", respostas: "Disponibilidade", dados: "Cadastro" };

  function descreverApagado(x) {
    const d = x.dados || {};
    if (x.colecao === "escalas") return `${d.titulo || "Escala"}${d.inicio ? ` · ${E.formatarPeriodo(d.inicio, d.fim)}` : ""}`;
    if (x.colecao === "respostas") { const p = porId(state.pessoas, d.pessoaId); return `${p ? p.nome : d.pessoaId || "?"}${d.inicio ? ` · ${E.formatarPeriodo(d.inicio, d.fim)}` : ""}`; }
    return x.id;
  }

  /** Lixeira: o que foi apagado nos últimos 30 dias volta com um toque. */
  async function telaLixeira() {
    const rec = servidor && servidor.recuperar;
    if (!rec) return;
    const lista = h("div", { class: "pilha pilha-2" }, h("p", { class: "muted small" }, "Carregando…"));
    painel({ titulo: "Lixeira", sub: "O que foi apagado fica aqui por 30 dias. Depois disso, ainda resta a cópia diária do servidor.", corpo: lista });
    let itens;
    try { itens = await rec.lixeira(); } catch (e) { return lista.replaceChildren(h("p", { class: "faixa alerta" }, e.code === "permission-denied" ? "Só a liderança vê a lixeira." : "Não consegui abrir a lixeira.")); }
    if (!itens.length) return lista.replaceChildren(h("p", { class: "muted" }, "Nada apagado nos últimos 30 dias."));
    lista.replaceChildren(h("ul", { class: "lista cartao" }, itens.map((x) => h("li", {}, h("div", { class: "linha" },
      h("span", { class: "encolhe" }, h("span", { class: "t" }, descreverApagado(x)), h("br"),
        h("span", { class: "s small muted" }, `${NOME_COLECAO[x.colecao] || x.colecao} · apagado em ${E.formatarData(x.em.slice(0, 10), "curta")} ${x.em.slice(11, 16)}${x.quem && x.quem !== "integrante" ? ` por ${x.quem}` : ""}`)),
      h("button", { class: "btn tonal", onclick: async (ev) => {
        ev.target.disabled = true;
        try { await rec.restaurar(x.chave); avisar("Restaurado. Recarregando…"); setTimeout(() => location.reload(), 900); }
        catch (e) { ev.target.disabled = false; avisar(e.message || "Não consegui restaurar."); }
      } }, "Restaurar"))))));
  }

  /** Cópias diárias guardadas no servidor (o banco como estava antes da primeira alteração do dia). */
  async function copiasDoServidor(caixa) {
    const rec = servidor && servidor.recuperar;
    if (!rec) return;
    caixa.replaceChildren(h("p", { class: "muted small" }, "Procurando cópias no servidor…"));
    let dias;
    try { dias = await rec.backups(); } catch (e) { return caixa.replaceChildren(); }
    if (!dias.length) return caixa.replaceChildren(h("p", { class: "muted small" }, "Ainda não há cópias diárias no servidor."));
    caixa.replaceChildren(h("span", {}, "Cópias diárias do servidor"), h("span", { class: "ajuda" }, `${dias.length} ${dias.length === 1 ? "dia guardado" : "dias guardados"} (até 60). Restaurar substitui tudo; dá para desfazer logo em seguida, e o que sair vai para a lixeira.`),
      h("ul", { class: "lista cartao" }, dias.slice(0, 15).map((d) => h("li", {}, h("div", { class: "linha" },
        h("span", { class: "encolhe" }, h("span", { class: "t" }, E.formatarData(d.dia, "longa")), h("br"), h("span", { class: "s small muted" }, `antes das alterações do dia · ${Math.round(d.tamanho / 1024)} KB`)),
        h("button", { class: "btn", onclick: async () => {
          try {
            const banco = await rec.backup(d.dia);
            const dados = estadoDoBanco(banco);
            if (!(dados.cultos || dados.pessoas)) return avisar("Essa cópia está vazia.");
            if (fecharAtual) fecharAtual(true);
            comDesfazer(`Dados voltaram ao dia ${E.formatarData(d.dia, "curta")}.`, () => { state = E.migrar(dados, D.configuracaoBase(), D.repertorio()); ui.escalaId = null; garantirEscalaAtual(); });
          } catch (e) { avisar(e.message || "Não consegui abrir essa cópia."); }
        } }, "Restaurar"))))));
  }

  function telaBackup() {
    const area = h("textarea", { id: "backup-texto", rows: 4, placeholder: "Ou cole aqui o conteúdo de um backup" });
    const arquivo = h("input", { type: "file", id: "backup-arquivo", accept: ".json,application/json", onchange: (e) => {
      const f = e.target.files[0];
      if (!f) return;
      const leitor = new FileReader();
      leitor.onload = () => restaurar(String(leitor.result));
      leitor.readAsText(f);
    } });
    const n = (k) => state[k].length;
    painel({
      titulo: "Backup",
      sub: armazem.db ? "Os dados ficam no servidor da igreja, iguais no celular e no computador." : "Os dados ficam neste aparelho. Se limpar o navegador, eles somem: guarde uma cópia.",
      corpo: [
        h("p", { class: "small muted num" }, `${n("pessoas")} pessoas · ${n("musicas")} músicas · ${n("cultos")} cultos · ${n("escalas")} escalas`),
        h("div", { style: "display:grid;grid-template-columns:1fr 1fr;gap:var(--e-2)" },
          h("button", { class: "btn tonal", onclick: baixarBackup }, icone("baixar"), "Baixar"),
          h("button", { class: "btn", onclick: () => copiar(JSON.stringify(state)) }, icone("copiar"), "Copiar dados")),
        servidor && servidor.recuperar && ui.coordena ? (() => { const caixa = h("div", { class: "campo" }); copiasDoServidor(caixa); return caixa; })() : null,
        h("div", { class: "campo" }, "Restaurar de um arquivo", h("span", { class: "ajuda" }, "Substitui tudo; dá para desfazer logo em seguida."), arquivo, area,
          h("button", { class: "btn a-esquerda", onclick: () => (area.value.trim() ? restaurar(area.value) : avisar("Cole o backup no campo.")) }, "Restaurar do texto")),
        h("div", { class: "campo" }, "Recomeçar",
          h("button", { class: "btn perigo a-esquerda", onclick: () => { fecharAtual(true); comDesfazer("Dados voltaram ao início.", () => { state = estadoInicial(); ui.escalaId = null; garantirEscalaAtual(); }); } }, "Voltar aos dados iniciais")),
      ],
      foco: ".btn.tonal",
    });
  }

  iniciar();
})();
