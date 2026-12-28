/*
 * Motor da Escala do Louvor.
 *
 * Funções puras: recebem o estado (equipe, repertório, cultos e regras) e
 * devolvem escalas, candidatos, avisos e textos. Não mexem no DOM nem no
 * armazenamento, para poderem ser testadas com `node --test`.
 *
 * Cada culto de uma escala tem a equipe (uma vaga por pessoa) e a lista de
 * músicas, na ordem em que serão cantadas. A liturgia é organizada pelo pastor
 * e não faz parte da ferramenta.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.EscalaEngine = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  const DIAS = ["Domingo", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado"];
  const DIAS_CURTOS = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
  const MESES = [
    "janeiro", "fevereiro", "março", "abril", "maio", "junho",
    "julho", "agosto", "setembro", "outubro", "novembro", "dezembro",
  ];
  const TIPOS_MUSICA = [
    { id: "hino", nome: "Salmos e Hinos" },
    { id: "louvor", nome: "Louvor" },
  ];
  const SEM_USO = 1e6; // "nunca cantada": fica à frente de qualquer música já cantada
  const APOIO = 1000; // quem só apoia numa função entra apenas quando nenhum titular pode

  /* ---------------------------------------------------------------- datas */

  function parseData(iso) {
    const [y, m, d] = String(iso).split("-").map(Number);
    return new Date(y, m - 1, d, 12); // meio-dia evita surpresas de fuso/horário de verão
  }

  function isoData(date) {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, "0");
    const d = String(date.getDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
  }

  function somarDias(iso, n) {
    const d = parseData(iso);
    d.setDate(d.getDate() + n);
    return isoData(d);
  }

  const diasEntre = (a, b) => Math.round((parseData(b) - parseData(a)) / 86400000);
  const diaSemana = (iso) => parseData(iso).getDay();

  /** 1 = primeira ocorrência daquele dia da semana no mês, 2 = segunda… */
  const semanaDoMes = (iso) => Math.floor((parseData(iso).getDate() - 1) / 7) + 1;

  function ehUltimaSemana(iso) {
    const d = parseData(iso);
    const mes = d.getMonth();
    d.setDate(d.getDate() + 7);
    return d.getMonth() !== mes;
  }

  function fimDoMes(anoMes) {
    const [y, m] = anoMes.split("-").map(Number);
    return isoData(new Date(y, m, 0, 12));
  }

  function formatarData(iso, estilo) {
    const d = parseData(iso);
    const dd = String(d.getDate()).padStart(2, "0");
    const mm = String(d.getMonth() + 1).padStart(2, "0");
    if (estilo === "curta") return `${dd}/${mm}`;
    if (estilo === "dia") return `${DIAS_CURTOS[d.getDay()]}, ${dd}/${mm}`;
    if (estilo === "longa") return `${DIAS[d.getDay()]}, ${d.getDate()} de ${MESES[d.getMonth()]}`;
    return `${dd}/${mm}/${d.getFullYear()}`;
  }

  function formatarPeriodo(inicio, fim) {
    const a = parseData(inicio);
    if (a.getDate() === 1 && fim === fimDoMes(inicio.slice(0, 7))) {
      return `${MESES[a.getMonth()][0].toUpperCase()}${MESES[a.getMonth()].slice(1)} de ${a.getFullYear()}`;
    }
    return `${formatarData(inicio, "curta")} a ${formatarData(fim)}`;
  }

  /** Indisponibilidades: "AAAA-MM-DD" ou "AAAA-MM-DD..AAAA-MM-DD". */
  function indisponivelEm(lista, iso) {
    return (lista || []).some((item) => {
      const [ini, fim] = String(item).split("..");
      return fim ? iso >= ini && iso <= fim : iso === ini;
    });
  }

  /* ------------------------------------------------------------- sorteio */

  function criarAleatorio(seed) {
    let a = (seed >>> 0) || 1;
    return function () {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function novoId(prefixo) {
    return `${prefixo}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
  }

  /** Escolhe o melhor candidato livre, sorteando entre os empatados. */
  function escolher(candidatos, chave, rand, folga) {
    const livres = candidatos.filter((c) => !c.bloqueio && c.atende !== false);
    if (!livres.length) return null;
    const melhor = chave(livres[0]);
    const empatados = livres.filter((c) => Math.abs(chave(c) - melhor) <= folga);
    return empatados[Math.floor(rand() * empatados.length)];
  }

  /* ----------------------------------------------------------- consultas */

  const porId = (lista, id) => (lista || []).find((x) => x.id === id);

  function normalizar(s) {
    return String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();
  }

  function rotuloMusica(m) {
    if (!m) return "";
    if (m.tipo === "louvor") return m.autor ? `${m.titulo} (${m.autor})` : m.titulo;
    if (m.numero && m.titulo) return `SH ${m.numero} · ${m.titulo}`;
    return m.numero ? `SH ${m.numero}` : m.titulo;
  }

  function nomeFuncao(state, id) {
    const f = porId(state.funcoes, id);
    return f ? f.nome : id;
  }

  function nomeTag(state, id) {
    const t = porId(state.tags, id);
    return t ? t.nome.toLowerCase() : id;
  }

  const nomeTipo = (tipo) => (TIPOS_MUSICA.find((t) => t.id === tipo) || { nome: tipo }).nome;

  /** "principal", "apoio" ou null: como a pessoa faz esta função. */
  function nivelFuncao(pessoa, funcao) {
    if (!pessoa) return null;
    if ((pessoa.funcoes || []).includes(funcao)) return "principal";
    if ((pessoa.apoio || []).includes(funcao)) return "apoio";
    return null;
  }

  /** Etiquetas exigidas de uma música deste tipo (orientação pastoral do culto solene). */
  function tagsExigidas(state, tipo, solene) {
    if (!solene) return [];
    const r = state.regras || {};
    return (tipo === "louvor" ? r.soleneTagsLouvor : r.soleneTagsHinario) || [];
  }

  /* -------------------------------------------------------- liturgia */
  // A ordem das músicas no culto de domingo (culto solene): 1º Salmos e Hinos trinitário, 2º Salmos e
  // Hinos do ofertório (qualquer um) e, depois, os louvores. Nos encontros da semana, Salmos e Hinos e
  // louvores são livres: só ficam os hinos antes dos louvores.

  /** Momento da liturgia de cada posição: { id, nome }, pela ordem dentro do tipo. */
  function momentoDaMusica(culto, k) {
    const vaga = culto.musicas[k];
    if (!vaga) return { id: "", nome: "" };
    if (vaga.tipo === "louvor") return { id: "louvor", nome: "Louvor" };
    if (!culto.solene) return { id: "hino", nome: "Salmos e Hinos" };
    const n = culto.musicas.slice(0, k).filter((v) => v.tipo === "hino").length;
    if (n === 0) return { id: "trinitario", nome: "Trinitário" };
    if (n === 1) return { id: "ofertorio", nome: "Ofertório" };
    return { id: "hino", nome: "Salmos e Hinos" };
  }

  /**
   * Etiquetas que a música desta posição precisa ter: no culto de domingo (solene) o 1º Salmos e Hinos é
   * trinitário, o do ofertório é livre e os louvores seguem a orientação pastoral; na semana, tudo livre.
   */
  function exigidasDaVaga(state, culto, k) {
    const vaga = culto.musicas[k];
    if (!vaga) return [];
    const r = state.regras || {};
    if (vaga.tipo === "hino") return momentoDaMusica(culto, k).id === "trinitario" ? (r.primeiroHinoTags || ["trinitario"]) : [];
    return tagsExigidas(state, vaga.tipo, culto.solene);
  }

  /** Põe os Salmos e Hinos antes dos louvores (sem mudar a ordem dentro de cada tipo); o "fixo" acompanha. */
  function ordenarLiturgia(culto) {
    const ordem = culto.musicas.map((v, k) => k).sort((a, b) => (culto.musicas[a].tipo === "hino" ? 0 : 1) - (culto.musicas[b].tipo === "hino" ? 0 : 1) || a - b);
    if (ordem.every((k, i) => k === i)) return culto;
    const nova = ordem.map((k) => culto.musicas[k]);
    culto.travados = (culto.travados || []).map((t) => {
      const [p, n] = t.split(":");
      return p === "m" ? `m:${ordem.indexOf(Number(n))}` : t;
    });
    culto.musicas = nova;
    return culto;
  }

  function aptaSolene(state, m) {
    return tagsExigidas(state, m.tipo, true).every((t) => (m.tags || []).includes(t));
  }

  /** Cultos do período, em ordem de data e hora, a partir dos cultos semanais ativos. */
  function listarOcorrencias(cultos, inicio, fim) {
    const lista = [];
    for (let d = inicio; d <= fim; d = somarDias(d, 1)) {
      const dow = diaSemana(d);
      const semana = semanaDoMes(d);
      const ultima = ehUltimaSemana(d);
      for (const c of cultos || []) {
        if (c.ativo === false || Number(c.diaSemana) !== dow) continue;
        const semanas = c.semanas || [];
        if (semanas.length && !semanas.includes(semana) && !(ultima && semanas.includes("ultima"))) continue;
        lista.push({ data: d, cultoId: c.id });
      }
    }
    const hora = (o) => (porId(cultos, o.cultoId) || {}).hora || "";
    return lista.sort((a, b) => (a.data + hora(a)).localeCompare(b.data + hora(b)));
  }

  /* ---------------------------------------------------- disponibilidade */

  /**
   * Respostas de disponibilidade: { id, pessoaId, inicio, fim, dias, obs, em }.
   * `dias` são as datas em que a pessoa PODE servir; as outras datas do período
   * contam como "não posso".
   */
  /** Escala cumprida: o último dia já passou. Ela vai para o arquivo e sai do início e do calendário. */
  function escalaCumprida(escala, hoje) {
    return !!escala && String(escala.fim || "") < hoje;
  }

  /** Escalas que ainda não terminaram, da que está em vigor (ou da mais próxima) para a mais distante. */
  function escalasAtivas(state, hoje) {
    return (state.escalas || []).filter((e) => !escalaCumprida(e, hoje)).sort((a, b) => a.inicio.localeCompare(b.inicio));
  }

  /** Escalas cumpridas, da mais recente para a mais antiga. */
  function escalasArquivadas(state, hoje) {
    return (state.escalas || []).filter((e) => escalaCumprida(e, hoje)).sort((a, b) => b.inicio.localeCompare(a.inicio));
  }

  /**
   * Período em que a equipe marca a disponibilidade: o da escala mais nova que ainda não terminou, ou o
   * período escolhido à mão (state.pedido), se for mais novo que ela. Nada em aberto: null.
   */
  function periodoDeDisponibilidade(state, hoje) {
    // A escala criada só para um culto especial não muda o período do pedido.
    const opcoes = escalasAtivas(state, hoje).filter((e) => !e.especial).map((e) => ({ inicio: e.inicio, fim: e.fim }));
    const p = state.pedido;
    if (p && p.inicio && p.fim && p.fim >= hoje) opcoes.push({ inicio: p.inicio, fim: p.fim });
    let escolhido = null;
    for (const o of opcoes) if (!escolhido || o.inicio > escolhido.inicio) escolhido = o;
    return escolhido;
  }

  function respostaDe(state, pessoaId, data) {
    let achada = null;
    for (const r of state.respostas || []) {
      if (r.pessoaId !== pessoaId || data < r.inicio || data > r.fim) continue;
      if (!achada || String(r.em || "") > String(achada.em || "")) achada = r;
    }
    return achada;
  }

  /** Turno de um culto pela hora: antes das 13h é "manha"; depois, "noite". */
  const turnoDe = (hora) => (String(hora || "") < "13:00" ? "manha" : "noite");
  const TURNOS = { manha: "manhã", noite: "noite" };

  /**
   * Disponibilidade para um culto da escala, contando os cultos que repetem a equipe dele (o da noite
   * que repete o da manhã): "nao" se não pode em algum, "sim" só se pode em todos, senão null.
   */
  function disponivelNoCulto(state, escala, culto, pessoaId) {
    const ligados = [culto, ...((escala && escala.cultos) || []).filter((c) => c !== culto && c.acompanha === culto.id)];
    const marcas = [...new Set(ligados.map((c) => `${c.data}|${turnoDe(c.hora)}`))].map((k) => { const [d, t] = k.split("|"); return disponivelEm(state, pessoaId, d, t); });
    if (marcas.includes("nao")) return "nao";
    return marcas.every((m) => m === "sim") ? "sim" : null;
  }

  /**
   * "sim", "nao" ou null (a pessoa não respondeu). Com a hora (ou o turno), vale a marca daquele
   * turno quando o dia tem cultos de manhã e de noite; sem ela, o dia todo.
   */
  function disponivelEm(state, pessoaId, data, horaOuTurno) {
    return estadoNoDia(respostaDe(state, pessoaId, data), data, horaOuTurno);
  }

  /**
   * "sim", "nao" ou null (não marcou) para um dia de uma resposta. Respostas novas guardam os dias
   * em que a pessoa NÃO pode em `nao`; nas antigas (sem `nao`), todo dia não marcado conta como "não posso".
   */
  function estadoNoDia(r, data, horaOuTurno) {
    if (!r) return null;
    if (horaOuTurno !== undefined && horaOuTurno !== null) {
      const turno = TURNOS[horaOuTurno] ? horaOuTurno : turnoDe(horaOuTurno);
      const vaga = `${data}@${turno}`;
      if ((r.dias || []).includes(vaga)) return "sim";
      if ((r.nao || []).includes(vaga)) return "nao";
    } else {
      // Sem turno: se marcou os turnos do dia, "sim" quando pode em algum, "nao" quando em nenhum.
      const turnos = ["manha", "noite"].map((t) => ((r.dias || []).includes(`${data}@${t}`) ? "sim" : (r.nao || []).includes(`${data}@${t}`) ? "nao" : null));
      if (turnos.includes("sim")) return "sim";
      if (turnos.every((t) => t === "nao")) return "nao";
    }
    if ((r.dias || []).includes(data)) return "sim";
    if (!Array.isArray(r.nao)) return "nao";
    return r.nao.includes(data) ? "nao" : null;
  }

  /** Há pedido de disponibilidade cobrindo esta data (alguém já respondeu)? */
  /** Sorteio só com quem marcou "posso" no dia (ligado, a não ser que a regra seja desligada). */
  const soQuemPode = (state) => !(state.regras && state.regras.soQuemPode === false);

  const pedidoCobre = (state, data) => (state.respostas || []).some((r) => data >= r.inicio && data <= r.fim);

  /** Dias de culto do período, cada um com os cultos daquele dia. */
  function diasDeCulto(state, inicio, fim) {
    const dias = [];
    const no = (data) => {
      let d = dias.find((x) => x.data === data);
      if (!d) dias.push((d = { data, cultos: [] }));
      return d;
    };
    for (const oc of listarOcorrencias(state.cultos, inicio, fim)) no(oc.data).cultos.push(porId(state.cultos, oc.cultoId));
    // Cultos especiais (Natal, aniversário da igreja…) também entram, para a equipe marcar a disponibilidade.
    for (const e of state.escalas || []) {
      for (const c of e.cultos || []) if (c.avulso && c.data >= inicio && c.data <= fim) no(c.data).cultos.push({ id: c.id, nome: c.nome, hora: c.hora, solene: !!c.solene, especial: true });
    }
    for (const d of dias) {
      d.cultos.sort((a, b) => String(a.hora || "").localeCompare(String(b.hora || "")));
      // Dia com culto de manhã e de noite: a pessoa marca cada turno.
      const turnos = [...new Set(d.cultos.map((c) => turnoDe(c.hora)))];
      d.vagas = turnos.length > 1
        ? turnos.map((t) => ({ chave: `${d.data}@${t}`, data: d.data, turno: t, cultos: d.cultos.filter((c) => turnoDe(c.hora) === t) }))
        : [{ chave: d.data, data: d.data, turno: null, cultos: d.cultos }];
    }
    return dias.sort((a, b) => a.data.localeCompare(b.data));
  }

  const idResposta = (pessoaId, inicio) => `${pessoaId}__${inicio}`;

  /** Código curto que a pessoa manda pelo WhatsApp quando não consegue salvar direto. */
  function codigoResposta(r) {
    const lista = (ds) => (ds || []).slice().sort().map((d) => formatarData(d.slice(0, 10), "curta") + (d.endsWith("@manha") ? "m" : d.endsWith("@noite") ? "n" : "")).join(",");
    const nao = Array.isArray(r.nao) && r.nao.length ? ` nao:${lista(r.nao)}` : "";
    return `#disp ${r.pessoaId} ${r.inicio} ${r.fim} ${lista(r.dias) || "-"}${nao}`;
  }

  function textoResposta(state, r) {
    const pessoa = porId(state.pessoas, r.pessoaId);
    // O dia aparece uma vez quando os turnos têm a mesma marca; senão, cada turno.
    const itens = diasDeCulto(state, r.inicio, r.fim).flatMap((d) => {
      const marcas = d.vagas.map((v) => estadoNoDia(r, v.data, v.turno));
      if (marcas.every((m) => m === marcas[0])) return [{ texto: formatarData(d.data, "dia"), estado: marcas[0] }];
      return d.vagas.map((v, i) => ({ texto: `${formatarData(v.data, "dia")} (${TURNOS[v.turno]})`, estado: marcas[i] }));
    });
    const com = (estado) => itens.filter((x) => x.estado === estado).map((x) => x.texto);
    const pode = com("sim");
    const nao = com("nao");
    const semMarca = com(null);
    return [
      `*Disponibilidade · ${pessoa ? pessoa.nome : r.pessoaId}*`,
      `_${formatarPeriodo(r.inicio, r.fim)}_`,
      `Posso: ${pode.join(", ") || "nenhum dia"}`,
      nao.length ? `Não posso: ${nao.join(", ")}` : "",
      semMarca.length ? `Sem resposta: ${semMarca.join(", ")}` : "",
      r.obs ? `Recado: ${r.obs}` : "",
      "",
      codigoResposta(r),
    ].filter((l, i, a) => l || (i > 0 && a[i - 1])).join("\n");
  }

  /** Lê os códigos "#disp …" colados (de uma ou várias mensagens). */
  function lerRespostas(state, texto) {
    const saida = [];
    // "#disp pessoa início fim 25/10,27/10 nao:29/10" (o trecho "nao:" só existe nas respostas novas).
    const re = /#disp[ \t]+(\S+)[ \t]+(\d{4}-\d{2}-\d{2})[ \t]+(\d{4}-\d{2}-\d{2})[ \t]*([^\n#]*)/gi;
    let m;
    while ((m = re.exec(String(texto || "")))) {
      const [, pessoaId, inicio, fim, resto] = m;
      if (!porId(state.pessoas, pessoaId)) continue;
      const datas = diasDeCulto(state, inicio, fim).map((d) => d.data);
      const ler = (lista) => {
        const achadas = [];
        for (const parte of String(lista || "").split(/[,\s]+/)) {
          const turno = /m$/i.test(parte) ? "@manha" : /n$/i.test(parte) ? "@noite" : "";
          const [dd, mm] = parte.replace(/[mn]$/i, "").split("/").map(Number);
          if (!dd || !mm) continue;
          const data = datas.find((x) => parseData(x).getDate() === dd && parseData(x).getMonth() + 1 === mm);
          if (data && !achadas.includes(data + turno)) achadas.push(data + turno);
        }
        return achadas;
      };
      const [podeTxt, naoTxt] = resto.split(/n[aã]o\s*:/i);
      const r = { id: idResposta(pessoaId, inicio), pessoaId, inicio, fim, dias: ler(podeTxt), obs: "", em: new Date().toISOString() };
      if (naoTxt !== undefined) r.nao = ler(naoTxt).filter((d) => !r.dias.includes(d));
      saida.push(r);
    }
    return saida;
  }

  /* ------------------------------------------------------ cultos ligados */

  /** O culto do mesmo dia cuja equipe e músicas este repete (ex.: o das 18h repete o das 9h). */
  function liderDe(escala, culto) {
    return culto && culto.acompanha ? (escala.cultos || []).find((c) => c.id === culto.acompanha && c !== culto) || null : null;
  }

  /**
   * O culto de quem este copia as músicas: o líder, a não ser que este tenha "músicas próprias"
   * (ex.: domingo à noite com a mesma equipe da manhã, mas outro repertório).
   */
  function liderMusical(escala, culto) {
    return culto && culto.musicasProprias ? null : liderDe(escala, culto);
  }

  /** Liga cada culto configurado com "acompanha" ao culto líder do mesmo dia. */
  function vincularCultos(state, escala) {
    for (const c of escala.cultos) {
      const cfg = !c.avulso && porId(state.cultos, c.cultoId);
      const alvo = cfg && cfg.acompanha;
      const alvoCfg = alvo && porId(state.cultos, alvo);
      const lider = alvoCfg && !alvoCfg.acompanha && escala.cultos.find((x) => x !== c && !x.avulso && x.data === c.data && x.cultoId === alvo);
      c.acompanha = lider ? lider.id : null;
    }
    return escala;
  }

  /**
   * Copia do culto líder a equipe e as músicas. A ordem das músicas escolhida
   * neste culto é mantida; as que o líder trocou entram no lugar das que saíram.
   */
  function sincronizarCulto(escala, culto) {
    const lider = liderDe(escala, culto);
    if (!lider) return ordenarLiturgia(culto);
    culto.equipe = lider.equipe.map((s) => ({ funcao: s.funcao, pessoaId: s.pessoaId }));
    if (culto.musicasProprias) return ordenarLiturgia(culto); // só a equipe vem do líder
    const restantes = lider.musicas.map((m) => ({ tipo: m.tipo, id: m.id }));
    const nova = culto.musicas.map((m) => {
      const i = m.id ? restantes.findIndex((r) => r.id === m.id) : -1;
      return i >= 0 ? restantes.splice(i, 1)[0] : null;
    });
    for (let k = 0; k < nova.length && restantes.length; k++) if (!nova[k]) nova[k] = restantes.shift();
    culto.musicas = nova.filter(Boolean).concat(restantes);
    return ordenarLiturgia(culto);
  }

  function sincronizarEscala(escala) {
    escala.cultos.forEach((c) => sincronizarCulto(escala, c));
    return escala;
  }

  /* ---------------------------------------------------------- histórico */

  /**
   * Quem serviu e o que foi cantado, por data. Considera as outras escalas
   * salvas e os demais cultos da escala em edição; `ignorar` deixa de fora o
   * próprio campo que está sendo sorteado. Um culto que repete outro do mesmo
   * dia conta uma vez só.
   */
  function montarUsos(state, escala, ignorar) {
    const usos = { pessoas: {}, musicas: {} };
    const add = (mapa, id, data, ref) => {
      if (id) (mapa[id] = mapa[id] || []).push({ data, ref });
    };
    for (const m of state.musicas || []) if (m.ultimaVez) add(usos.musicas, m.id, m.ultimaVez, { atual: false });
    const escalas = (state.escalas || []).filter((e) => !escala || e.id !== escala.id);
    if (escala) escalas.push(escala);
    for (const e of escalas) {
      const atual = !!escala && e.id === escala.id;
      (e.cultos || []).forEach((c, ci) => {
        if (liderMusical(e, c)) return;
        if (!liderDe(e, c)) (c.equipe || []).forEach((s, si) => {
          if (!(atual && ignorar === `${ci}:e:${si}`)) add(usos.pessoas, s.pessoaId, c.data, { atual, ci });
        });
        (c.musicas || []).forEach((m, k) => {
          if (!(atual && ignorar === `${ci}:m:${k}`)) add(usos.musicas, m.id, c.data, { atual, ci });
        });
      });
    }
    return usos;
  }

  const serveNoCulto = (culto, pessoaId) => (culto.equipe || []).some((s) => s.pessoaId === pessoaId);

  /* ---------------------------------------------------------- candidatos */

  /** O que pesa na escolha de uma pessoa: quantas vezes já serve, se serve no culto anterior ou no mesmo dia. */
  function detalhesPessoa(escala, ci, pessoa, usos) {
    const culto = escala.cultos[ci];
    const lista = usos.pessoas[pessoa.id] || [];
    const naEscala = lista.filter((u) => u.ref.atual).length;
    const recentes = lista.filter((u) => !u.ref.atual && Math.abs(diasEntre(u.data, culto.data)) <= 90).length;
    const proprios = escala.cultos.filter((c) => !liderDe(escala, c));
    const pos = proprios.indexOf(culto);
    const anterior = pos > 0 ? proprios[pos - 1] : null;
    const noAnterior = !!(anterior && serveNoCulto(anterior, pessoa.id));
    const mesmoDia = proprios.some((c) => c !== culto && c.data === culto.data && serveNoCulto(c, pessoa.id));
    return { naEscala, recentes, noAnterior, mesmoDia };
  }

  function pontuarPessoa(escala, ci, pessoa, usos) {
    const d = detalhesPessoa(escala, ci, pessoa, usos);
    return d.naEscala * 10 + d.recentes * 1.5 + (d.noAnterior ? 6 : 0) + (d.mesmoDia ? 8 : 0);
  }

  /**
   * Pessoas que podem ocupar uma vaga, das mais indicadas às menos indicadas.
   * `bloqueio` explica por que alguém não deveria ser escalado.
   */
  function candidatosPessoa(state, escala, ci, si) {
    const culto = escala.cultos[ci];
    const vaga = culto.equipe[si];
    const usos = montarUsos(state, escala, `${ci}:e:${si}`);
    const acumula = state.regras && state.regras.permitirAcumular;
    return (state.pessoas || [])
      .filter((p) => p.ativo !== false && nivelFuncao(p, vaga.funcao))
      .map((p) => {
        const apoio = nivelFuncao(p, vaga.funcao) === "apoio";
        const disp = disponivelNoCulto(state, escala, culto, p.id);
        const semResposta = disp === null && pedidoCobre(state, culto.data);
        let bloqueio = "";
        if (indisponivelEm(p.indisponivel, culto.data)) bloqueio = "não pode nesta data";
        else if (disp === "nao") bloqueio = "marcou que não pode";
        // Regra da igreja: o sorteio só põe quem marcou "posso" neste dia na disponibilidade.
        else if (disp !== "sim" && soQuemPode(state)) bloqueio = "não marcou que pode";
        else if (p.cultos && p.cultos.length && culto.cultoId && !p.cultos.includes(culto.cultoId)) bloqueio = "não serve neste culto";
        else if (!acumula && culto.equipe.some((s, i) => i !== si && s.pessoaId === p.id)) bloqueio = "já tem outra função neste culto";
        const vezes = (usos.pessoas[p.id] || []).filter((u) => u.ref.atual).length;
        // Quem confirmou que pode vem antes de quem ainda não respondeu.
        const det = detalhesPessoa(escala, ci, p, usos);
        const score = pontuarPessoa(escala, ci, p, usos) + (apoio ? APOIO : 0) + (semResposta ? 15 : 0);
        // Motivos em palavras, para quem escolhe entender a ordem.
        const motivos = [
          disp === "sim" ? "marcou que pode" : semResposta ? "não respondeu a disponibilidade" : "",
          vezes ? `serve ${vezes}× nesta escala` : "ainda não serve nesta escala",
          det.noAnterior ? "serve no culto anterior" : "",
          det.mesmoDia ? "já serve em outro culto do dia" : "",
          apoio ? "só apoio nesta função" : "",
        ].filter(Boolean);
        return { pessoa: p, apoio, disp, semResposta, bloqueio, vezes, score, motivos };
      })
      .sort((a, b) => (a.bloqueio ? 1 : 0) - (b.bloqueio ? 1 : 0) || a.score - b.score || a.pessoa.nome.localeCompare(b.pessoa.nome));
  }

  /**
   * Músicas para uma posição do culto. `atende` diz se a música segue a
   * orientação pastoral (culto solene); `distancia` é quantos dias faltam ou
   * passaram desde o uso mais próximo.
   */
  function candidatosMusica(state, escala, ci, k) {
    const culto = escala.cultos[ci];
    const vaga = culto.musicas[k];
    const usos = montarUsos(state, escala, `${ci}:m:${k}`);
    const intervalo = ((state.regras && state.regras.intervaloMusicaSemanas) || 0) * 7;
    const noCulto = new Set(culto.musicas.filter((m, kk) => kk !== k).map((m) => m.id));
    const exigidas = exigidasDaVaga(state, culto, k);
    return (state.musicas || [])
      .filter((m) => m.ativo !== false && m.tipo === vaga.tipo)
      .map((m) => {
        const faltam = exigidas.filter((t) => !(m.tags || []).includes(t));
        let distancia = SEM_USO;
        let dataPerto = null;
        for (const u of usos.musicas[m.id] || []) {
          const dist = Math.abs(diasEntre(u.data, culto.data));
          if (dist < distancia) { distancia = dist; dataPerto = u.data; }
        }
        const passadas = (usos.musicas[m.id] || []).map((u) => u.data).filter((d) => d <= culto.data).sort();
        let bloqueio = "";
        if (noCulto.has(m.id)) bloqueio = "já está neste culto";
        else if (distancia < intervalo) {
          if (distancia === 0) bloqueio = "cantada no mesmo dia";
          else if (dataPerto < culto.data) bloqueio = `cantada há ${distancia} dias`;
          else bloqueio = `já programada para ${formatarData(dataPerto, "curta")}`;
        }
        return { musica: m, atende: !faltam.length, faltam, ultima: passadas[passadas.length - 1] || null, distancia, bloqueio };
      })
      .sort((a, b) =>
        (b.atende ? 1 : 0) - (a.atende ? 1 : 0) ||
        (a.bloqueio ? 1 : 0) - (b.bloqueio ? 1 : 0) ||
        b.distancia - a.distancia ||
        rotuloMusica(a.musica).localeCompare(rotuloMusica(b.musica), "pt-BR", { numeric: true })
      );
  }

  /* ------------------------------------------------------------- geração */

  function esqueletoCulto(state, data, cfg, extra) {
    extra = extra || {};
    const equipe = [];
    for (const req of cfg.equipe || []) {
      for (let i = 0; i < (Number(req.qtd) || 0); i++) equipe.push({ funcao: req.funcao, pessoaId: null });
    }
    const qtd = cfg.musicas || {};
    const musicas = [];
    for (const t of TIPOS_MUSICA) for (let i = 0; i < (Number(qtd[t.id]) || 0); i++) musicas.push({ tipo: t.id, id: null });
    return {
      id: novoId("c"),
      data,
      cultoId: cfg.id || null,
      nome: extra.nome || cfg.nome || "Culto",
      hora: extra.hora || cfg.hora || "",
      solene: extra.solene !== undefined && extra.solene !== null ? !!extra.solene : !!cfg.solene,
      acompanha: null,
      equipe,
      musicas,
      travados: [],
      obs: "",
    };
  }

  /** Preenche os campos vazios (e não fixados) de um culto já montado. */
  function preencherCulto(state, escala, ci, rand) {
    const culto = escala.cultos[ci];
    if (liderMusical(escala, culto)) return sincronizarCulto(escala, culto);
    if (liderDe(escala, culto)) sincronizarCulto(escala, culto); // a equipe vem do líder; as músicas são escolhidas abaixo
    const fixo = new Set(culto.travados || []);
    const titulares = (f) => (state.pessoas || []).filter((p) => p.ativo !== false && nivelFuncao(p, f) === "principal").length;
    // Funções com menos gente são preenchidas primeiro, para não "gastar" quem é insubstituível.
    const ordem = culto.equipe.map((s, si) => si).sort((a, b) => titulares(culto.equipe[a].funcao) - titulares(culto.equipe[b].funcao));
    for (const si of liderDe(escala, culto) ? [] : ordem) {
      const vaga = culto.equipe[si];
      if (vaga.pessoaId || fixo.has(`e:${si}`)) continue;
      const c = escolher(candidatosPessoa(state, escala, ci, si), (x) => x.score, rand, 0.5);
      vaga.pessoaId = c ? c.pessoa.id : null;
    }
    culto.musicas.forEach((vaga, k) => {
      if (vaga.id || fixo.has(`m:${k}`)) return;
      const lista = candidatosMusica(state, escala, ci, k);
      // Músicas nunca cantadas empatam entre si; as já cantadas têm ~1 semana de folga.
      let c = escolher(lista, (x) => x.distancia, rand, 7);
      // Repertório curto: antes de deixar vazio, aceita repetir a cantada há mais tempo.
      if (!c) {
        const relaxada = lista.filter((x) => x.bloqueio && x.bloqueio !== "já está neste culto").map((x) => Object.assign({}, x, { bloqueio: "" }));
        c = escolher(relaxada, (x) => x.distancia, rand, 0);
      }
      vaga.id = c ? c.musica.id : null;
    });
    return culto;
  }

  function ordenarCultos(escala) {
    escala.cultos.sort((a, b) => (a.data + (a.hora || "")).localeCompare(b.data + (b.hora || "")));
  }

  /** Recria o culto pela configuração atual, mantendo os campos fixados. */
  function manterFixos(state, velho, cfg) {
    const novo = velho.avulso ? JSON.parse(JSON.stringify(velho)) : esqueletoCulto(state, velho.data, cfg);
    const fixo = new Set(velho.travados || []);
    novo.id = velho.id;
    novo.avulso = !!velho.avulso;
    novo.obs = velho.obs || "";
    if (velho.musicasProprias) novo.musicasProprias = true;
    const travados = new Set();
    novo.equipe.forEach((s, si) => {
      const v = velho.equipe[si];
      s.pessoaId = fixo.has(`e:${si}`) && v && v.funcao === s.funcao ? v.pessoaId : null;
      if (s.pessoaId) travados.add(`e:${si}`);
      if (s.pessoaId && v.fixadoEm) s.fixadoEm = v.fixadoEm;
    });
    novo.musicas.forEach((m, k) => {
      const v = velho.musicas[k];
      m.id = fixo.has(`m:${k}`) && v && v.tipo === m.tipo ? v.id : null;
      if (m.id) travados.add(`m:${k}`);
    });
    // Vagas acrescentadas à mão (além do que o culto pede) e já preenchidas continuam.
    if (!velho.avulso) {
      velho.equipe.forEach((v, si) => {
        if (si < novo.equipe.length || !fixo.has(`e:${si}`) || !v.pessoaId) return;
        novo.equipe.push(v.fixadoEm ? { funcao: v.funcao, pessoaId: v.pessoaId, fixadoEm: v.fixadoEm } : { funcao: v.funcao, pessoaId: v.pessoaId });
        travados.add(`e:${novo.equipe.length - 1}`);
      });
      velho.musicas.forEach((v, k) => {
        if (k < novo.musicas.length || !fixo.has(`m:${k}`) || !v.id) return;
        novo.musicas.push({ tipo: v.tipo, id: v.id });
        travados.add(`m:${novo.musicas.length - 1}`);
      });
    }
    novo.travados = [...travados];
    return novo;
  }

  /**
   * Gera uma escala para o período. Se `anterior` for informada, os campos
   * fixados dela são mantidos e os cultos extras continuam.
   */
  function gerarEscala(state, opcoes, anterior) {
    const seed = opcoes.seed !== undefined ? opcoes.seed : Math.floor(Math.random() * 2 ** 31);
    const rand = criarAleatorio(seed);
    const escala = {
      id: (anterior && anterior.id) || novoId("esc"),
      titulo: opcoes.titulo || (anterior && anterior.titulo) || "Escala do louvor",
      inicio: opcoes.inicio,
      fim: opcoes.fim,
      tipo: opcoes.tipo || (anterior && anterior.tipo) || "personalizado",
      status: (anterior && anterior.status) || "rascunho",
      criadaEm: (anterior && anterior.criadaEm) || new Date().toISOString(),
      seed,
      aMao: !!opcoes.vazia, // montada à mão: as respostas novas não preenchem as vagas sozinhas
      cultos: [],
    };
    // Cultos da semana tirados à mão desta escala (ex.: o dia virou culto especial): não voltam ao sortear de novo.
    const removidos = ((anterior && anterior.removidos) || []).filter((x) => x.data >= opcoes.inicio && x.data <= opcoes.fim);
    if (removidos.length) escala.removidos = removidos;
    for (const oc of listarOcorrencias(state.cultos, opcoes.inicio, opcoes.fim)) {
      if (removidos.some((x) => x.data === oc.data && x.cultoId === oc.cultoId)) continue;
      const cfg = porId(state.cultos, oc.cultoId);
      const velho = anterior && anterior.cultos.find((c) => c.data === oc.data && c.cultoId === oc.cultoId && !c.avulso);
      escala.cultos.push(velho ? manterFixos(state, velho, cfg) : esqueletoCulto(state, oc.data, cfg));
    }
    for (const a of anterior ? anterior.cultos.filter((c) => c.avulso && c.data >= opcoes.inicio && c.data <= opcoes.fim) : []) {
      escala.cultos.push(manterFixos(state, a, {}));
    }
    ordenarCultos(escala);
    vincularCultos(state, escala);
    // Os cultos solenes escolhem primeiro: o repertório apto a eles costuma ser o mais curto.
    const ordem = escala.cultos.map((_, ci) => ci).sort((a, b) => (escala.cultos[b].solene ? 1 : 0) - (escala.cultos[a].solene ? 1 : 0) || a - b);
    // Com `vazia`, a escala sai só com as vagas: quem monta escolhe pessoas e músicas à mão.
    if (!opcoes.vazia) {
      ordem.filter((ci) => !escala.cultos[ci].acompanha).forEach((ci) => preencherCulto(state, escala, ci, rand));
      ordem.filter((ci) => escala.cultos[ci].acompanha && escala.cultos[ci].musicasProprias).forEach((ci) => preencherCulto(state, escala, ci, rand));
    }
    return sincronizarEscala(escala);
  }

  /**
   * Mantém a escala em dia quando alguém muda a disponibilidade depois de ela montada, só nos cultos que
   * ainda vão acontecer: sai quem agora não pode (ou, com a regra "só quem pode", quem não marcou "posso")
   * e as vagas vazias recebem quem marcou que pode. O que foi fixado à mão só muda quando a própria
   * pessoa marca "não posso" depois de ser fixada (`fixadoEm`); na escala montada à mão, as vagas não
   * são preenchidas sozinhas. Devolve as mudanças: { ci, funcao, saiu, entrou }.
   */
  function ajustarEscalaComRespostas(state, escala, hoje, rand) {
    rand = rand || Math.random;
    const mudancas = [];
    if (escalaCumprida(escala, hoje)) return mudancas;
    const titulares = (f) => (state.pessoas || []).filter((p) => p.ativo !== false && nivelFuncao(p, f) === "principal").length;
    escala.cultos.forEach((culto, ci) => {
      if (culto.data < hoje || liderDe(escala, culto)) return;
      const fixo = new Set(culto.travados || []);
      culto.equipe.forEach((v, si) => {
        if (!v.pessoaId) return;
        const p = porId(state.pessoas, v.pessoaId);
        const disp = disponivelNoCulto(state, escala, culto, v.pessoaId);
        if (fixo.has(`e:${si}`)) {
          // Fixado à mão: sai só se a pessoa disse "não posso" depois de ser fixada.
          const r = respostaDe(state, v.pessoaId, culto.data);
          if (disp !== "nao" || !r || String(r.em || "") <= String(v.fixadoEm || "")) return;
          fixo.delete(`e:${si}`);
          culto.travados = (culto.travados || []).filter((t) => t !== `e:${si}`);
        } else {
          const naoPode = !p || p.ativo === false || indisponivelEm(p.indisponivel, culto.data) || disp === "nao" || (disp !== "sim" && soQuemPode(state));
          if (!naoPode) return;
        }
        mudancas.push({ ci, funcao: v.funcao, saiu: v.pessoaId, entrou: null });
        v.pessoaId = null;
        delete v.fixadoEm;
      });
      if (escala.aMao) return;
      const ordem = culto.equipe.map((x, si) => si).sort((a, b) => titulares(culto.equipe[a].funcao) - titulares(culto.equipe[b].funcao));
      for (const si of ordem) {
        const v = culto.equipe[si];
        if (v.pessoaId || fixo.has(`e:${si}`)) continue;
        const c = escolher(candidatosPessoa(state, escala, ci, si), (x) => x.score, rand, 0.5);
        if (!c) continue;
        v.pessoaId = c.pessoa.id;
        const saida = mudancas.find((m) => m.ci === ci && m.funcao === v.funcao && !m.entrou);
        if (saida) saida.entrou = c.pessoa.id;
        else mudancas.push({ ci, funcao: v.funcao, saiu: null, entrou: c.pessoa.id });
      }
    });
    sincronizarEscala(escala);
    return mudancas;
  }

  /** Acrescenta um culto extra (Natal, aniversário da igreja…) com a equipe de um culto da semana. */
  function adicionarCultoExtra(state, escala, opcoes, rand) {
    const modelo = porId(state.cultos, opcoes.cultoId) || { equipe: [], musicas: { hino: 2, louvor: 2 } };
    // Vagas e músicas próprias (culto especial) ou as do culto da semana escolhido como modelo.
    const cfg = Object.assign({}, modelo, opcoes.equipe ? { equipe: opcoes.equipe } : {}, opcoes.musicas ? { musicas: opcoes.musicas } : {});
    const culto = esqueletoCulto(state, opcoes.data, cfg, opcoes);
    culto.avulso = true;
    culto.cultoId = null;
    escala.cultos.push(culto);
    ordenarCultos(escala);
    const ci = escala.cultos.indexOf(culto);
    if (!opcoes.vazia) preencherCulto(state, escala, ci, rand || Math.random);
    return ci;
  }

  /**
   * Culto em dia especial (Natal, aniversário da igreja…), em qualquer data. Entra na escala que cobre a data;
   * se nenhuma cobre, ganha uma escala própria só daquele dia (marcada como especial).
   * Devolve { escala, ci, nova }.
   */
  function cultoEspecial(state, opcoes, rand) {
    const cobre = (state.escalas || []).filter((e) => e.inicio <= opcoes.data && e.fim >= opcoes.data).sort((a, b) => (a.especial ? 1 : 0) - (b.especial ? 1 : 0));
    let escala = cobre[0];
    const nova = !escala;
    if (nova) {
      escala = { id: novoId("esc"), titulo: opcoes.nome || "Culto especial", inicio: opcoes.data, fim: opcoes.data, tipo: "especial", especial: true, status: "rascunho", criadaEm: new Date().toISOString(), seed: Math.floor((rand || Math.random)() * 2 ** 31), aMao: !!opcoes.vazia, cultos: [] };
      state.escalas = (state.escalas || []).concat(escala);
    }
    const ci = adicionarCultoExtra(state, escala, opcoes, rand);
    return { escala, ci, nova };
  }

  /** Sorteia de novo um único campo: "e:si" (pessoa) ou "m:k" (música). */
  function sortearCampo(state, escala, ci, campo, rand) {
    rand = rand || Math.random;
    const culto = escala.cultos[ci];
    const [tipo, n] = campo.split(":");
    if (liderDe(escala, culto) && (tipo === "e" || liderMusical(escala, culto))) return escala; // segue o culto líder
    const i = Number(n);
    if (tipo === "e") {
      const atual = culto.equipe[i].pessoaId;
      const c = escolher(candidatosPessoa(state, escala, ci, i).filter((x) => x.pessoa.id !== atual), (x) => x.score, rand, 3);
      if (c) culto.equipe[i].pessoaId = c.pessoa.id;
    } else if (tipo === "m") {
      const atual = culto.musicas[i].id;
      const c = escolher(candidatosMusica(state, escala, ci, i).filter((x) => x.musica.id !== atual), (x) => x.distancia, rand, 21);
      if (c) culto.musicas[i].id = c.musica.id;
    }
    return sincronizarEscala(escala);
  }

  /** Limpa o que não está fixado e sorteia o culto de novo. */
  function sortearCulto(state, escala, ci, rand) {
    const culto = escala.cultos[ci];
    const fixo = new Set(culto.travados || []);
    if (!liderMusical(escala, culto)) {
      if (!liderDe(escala, culto)) culto.equipe.forEach((s, si) => { if (!fixo.has(`e:${si}`)) s.pessoaId = null; });
      culto.musicas.forEach((m, k) => { if (!fixo.has(`m:${k}`)) m.id = null; });
      preencherCulto(state, escala, ci, rand || Math.random);
    }
    return sincronizarEscala(escala);
  }

  /**
   * Tira um culto da escala. Com `comSeguidores`, saem junto os cultos que repetem a equipe dele
   * (ex.: o domingo inteiro). Os cultos da semana ficam anotados em `removidos`, para não voltarem
   * quando a escala for sorteada de novo. Devolve quantos cultos saíram.
   */
  function tirarCulto(escala, ci, comSeguidores) {
    const culto = escala.cultos[ci];
    if (!culto) return 0;
    const sair = [culto, ...(comSeguidores ? escala.cultos.filter((c) => c !== culto && c.acompanha === culto.id) : [])];
    // Quem repetia este culto e fica passa a ser um culto próprio (com a equipe e as músicas que já tinha).
    for (const c of escala.cultos) if (!sair.includes(c) && c.acompanha === culto.id) { c.acompanha = null; delete c.musicasProprias; }
    for (const c of sair) {
      if (c.avulso || !c.cultoId) continue;
      escala.removidos = (escala.removidos || []).concat([{ data: c.data, cultoId: c.cultoId }]);
    }
    escala.cultos = escala.cultos.filter((c) => !sair.includes(c));
    return sair.length;
  }

  /** Coloca a música na posição k; se ela já estava em outra posição do culto, as duas trocam. */
  function colocarMusica(culto, k, id) {
    const atual = culto.musicas[k].id;
    if (id) culto.musicas.forEach((m, kk) => { if (kk !== k && m.id === id) m.id = atual; });
    culto.musicas[k].id = id;
    return culto;
  }

  /**
   * Cultos que ainda vão acontecer, nas escalas em aberto, para pôr uma música. O culto que repete outro
   * do mesmo dia (ex.: domingo à noite) vem junto com o principal, em `junto`.
   */
  function cultosParaAdicionar(state, hoje) {
    const lista = [];
    for (const e of state.escalas || []) {
      if (escalaCumprida(e, hoje)) continue;
      e.cultos.forEach((c, ci) => {
        if (c.data < hoje || liderMusical(e, c)) return;
        const junto = e.cultos.filter((x) => liderMusical(e, x) === c);
        const dow = diaSemana(c.data);
        lista.push({ escala: e, ci, culto: c, junto, fimDeSemana: dow === 0 || dow === 6, solene: !!c.solene || junto.some((x) => x.solene) });
      });
    }
    return lista.sort((a, b) => `${a.culto.data}${a.culto.hora || ""}`.localeCompare(`${b.culto.data}${b.culto.hora || ""}`));
  }

  /**
   * Põe a música no culto (e nos que o repetem): na primeira vaga livre do mesmo tipo ou numa vaga nova
   * no fim. Fica fixada, para não sair quando sortearem de novo. Já estando no culto, não muda nada.
   */
  function adicionarMusicaAoCulto(state, escala, ci, musicaId) {
    const m = porId(state.musicas, musicaId);
    let culto = escala.cultos[ci];
    culto = liderMusical(escala, culto) || culto;
    if (!m) return { ok: false, motivo: "música não encontrada" };
    if (culto.musicas.some((v) => v.id === musicaId)) return { ok: false, motivo: "já está neste culto" };
    let k = culto.musicas.findIndex((v) => v.tipo === m.tipo && !v.id);
    const novaVaga = k < 0;
    if (novaVaga) k = adicionarMusica(culto, m.tipo);
    culto.musicas[k].id = musicaId;
    if (!(culto.travados || []).includes(`m:${k}`)) culto.travados = [...(culto.travados || []), `m:${k}`];
    sincronizarEscala(escala);
    return { ok: true, k, novaVaga, culto };
  }

  /** Move a música da posição k para k + delta (muda a ordem do culto). */
  function moverMusica(culto, k, delta) {
    const j = k + delta;
    if (j < 0 || j >= culto.musicas.length) return culto;
    if (culto.musicas[j].tipo !== culto.musicas[k].tipo) return culto; // hinos antes dos louvores (liturgia)
    [culto.musicas[k], culto.musicas[j]] = [culto.musicas[j], culto.musicas[k]];
    // A marca de "fixa" acompanha a música.
    const fixo = new Set(culto.travados || []);
    const fk = fixo.delete(`m:${k}`);
    const fj = fixo.delete(`m:${j}`);
    if (fk) fixo.add(`m:${j}`);
    if (fj) fixo.add(`m:${k}`);
    culto.travados = [...fixo];
    return culto;
  }

  /* ------------------------------------------------------------ avisos */

  /* ---------------------------------------------- temas do hinário */

  /**
   * Índice de Assuntos do Salmos e Hinos: seções e subtemas por faixa de números. `tambem` são os
   * números entre parênteses no índice: hinos de outras seções que servem também naquele assunto.
   */
  const S = (nome, de, ate, tambem) => ({ nome, de, ate, tambem: tambem || [] });
  const TEMAS_HINARIO = [
    { id: "salmos", nome: "Salmos", de: 1, ate: 28, subtemas: [] },
    { id: "trindade", nome: "Trindade", de: 29, ate: 36, subtemas: [S("Invocação", 29, 34, [245]), S("Louvor", 35, 36, [31, 32, 239, 241])] },
    { id: "deus", nome: "Deus", de: 37, ate: 70, subtemas: [
      S("Criador e Pai", 37, 38, [6]), S("Governo e Providência", 39, 42, [27, 67]), S("Amor e Compaixão", 43, 45, [22, 233]),
      S("Fidelidade e Promessa", 46, 50), S("Amparo e Direção", 51, 56, [14, 16, 18, 24]), S("Louvor", 57, 70, [11, 21, 28, 248])] },
    { id: "jesus-cristo", nome: "Jesus Cristo", de: 71, ate: 213, subtemas: [
      S("Advento", 71, 72), S("Nascimento", 73, 92), S("Ministério", 93, 102), S("Entrada Triunfal", 103, 107),
      S("Paixão e Morte", 108, 112, [100, 152, 155, 157]), S("Ressurreição e Ascensão", 113, 123), S("Segunda Vinda", 124, 133, [17]),
      S("Amor e Compaixão", 134, 150), S("Sacrifício Redentor", 151, 163), S("Pastor e Guia", 164, 167, [7, 8]),
      S("Amparo e Direção", 168, 177, [28, 144]), S("Obra Completa", 178, 182), S("Preciosidade de Jesus", 183, 193, [142]),
      S("Louvor e Exaltação", 194, 213, [5, 22, 160])] },
    { id: "espirito-santo", nome: "Espírito Santo", de: 214, ate: 218, subtemas: [] },
    { id: "culto-publico", nome: "Culto público", de: 219, ate: 272, subtemas: [
      S("Invocação", 219, 226), S("Convite à Adoração e Louvor", 227, 244, [20, 182]), S("Início do Culto", 245, 256, [31, 36, 195]),
      S("Para Leitura Bíblica", 257, 260), S("Ofertório", 261, 261), S("Encerramento do Culto", 262, 270), S("Bênção", 271, 272)] },
    { id: "evangelho", nome: "Evangelho e salvação", de: 273, ate: 311, subtemas: [
      S("Boas Novas de Salvação", 273, 276), S("Convite à Salvação", 277, 308), S("Brevidade da Vida", 309, 311)] },
    { id: "vida-crista", nome: "Vida cristã", de: 312, ate: 485, subtemas: [
      S("Arrependimento e Contrição", 312, 316), S("Conversão e Rendição", 317, 329), S("Consagração Pessoal", 330, 353),
      S("Santificação", 354, 357), S("Comunhão, Direção e Presença de Deus", 358, 370, [12, 13]),
      S("Proteção, Consolação e Paz", 371, 375, [53, 308]), S("Conflito e Vitória", 376, 377, [356]),
      S("Gratidão e Ação de Graças", 378, 383, [22, 23, 406]), S("Felicidade e Regozijo", 384, 403, [1, 2, 174, 185, 188, 323]),
      S("Confiança", 404, 418, [9, 54, 342]), S("Segurança e Proteção", 419, 428), S("Fraternidade Cristã", 429, 433, [26]),
      S("Testemunho Cristão", 434, 438), S("Fidelidade e Serviço", 439, 452), S("Evangelização e Missões", 453, 462),
      S("Combate e Coroa", 463, 476, [342]), S("Bênção e Salvação", 477, 484, [10, 110, 234, 276, 329, 438]), S("Reconciliação", 485, 485, [303])] },
    { id: "oracao", nome: "Oração e súplica", de: 486, ate: 534, subtemas: [
      S("Reunião de Oração", 486, 491, [3, 108, 219]), S("Direção, Compaixão e Auxílio", 492, 509, [4, 15, 25, 170]),
      S("Santificação, Avivamento e Submissão", 510, 517, [216, 357]), S("Órfãos e Viúvas", 518, 518), S("Viajantes", 519, 519),
      S("Oração Matutina", 520, 522), S("Oração Vespertina", 523, 524), S("Oração Noturna", 525, 531), S("Por Israel", 532, 533), S("Refeições", 534, 534)] },
    { id: "igreja", nome: "Igreja", de: 535, ate: 559, subtemas: [
      S("Alicerce e Redenção", 535, 536), S("Batismo e Recepção de Membros", 537, 539), S("Ceia do Senhor", 540, 548, [159]),
      S("Consagração de Templo", 549, 549), S("Escolha e Consagração de Obreiros", 550, 551), S("Oração pela Igreja", 552, 552, [432]),
      S("Casamento", 553, 555), S("Apresentação de Criança", 556, 556, [608]), S("Ofício Fúnebre", 557, 559)] },
    { id: "vida-futura", nome: "Vida futura", de: 560, ate: 592, subtemas: [
      S("Insatisfação da Presente Vida", 560, 562, [132, 193]), S("Certeza e Alegria do Céu", 563, 577, [125]),
      S("O Lar Celeste", 578, 585, [148]), S("A Pátria do Cristão", 586, 592)] },
    { id: "criancas", nome: "Crianças", de: 593, ate: 615, subtemas: [
      S("Louvor das Crianças", 593, 594), S("Testemunho de Cristo", 595, 603), S("Nos Estudos", 604, 605),
      S("Na Presença de Deus", 606, 607), S("Convite à Salvação", 608, 613), S("Oração Infantil", 614, 615)] },
    { id: "especiais", nome: "Assuntos especiais", de: 616, ate: 650, subtemas: [
      S("Ano Novo", 616, 620), S("Aniversário", 621, 621), S("Dia das Mães", 622, 622), S("Lar Cristão", 623, 624),
      S("Bíblia", 625, 626, [257, 260]), S("Pátria", 627, 629, [460, 461]), S("Dia do Senhor", 630, 632, [19]),
      S("Estudante Cristão", 633, 635), S("Escola Paroquial", 636, 639), S("Dia da Reforma", 640, 640),
      S("Uniões Femininas", 641, 643), S("Uniões da Mocidade", 644, 649, [469]), S("Despedida", 650, 650)] },
  ];
  TEMAS_HINARIO.forEach((t) => t.subtemas.forEach((st, i) => { st.id = `${t.id}:${i + 1}`; st.tema = t; }));

  const numeroDoHino = (m) => (m && m.tipo === "hino" ? parseInt(String(m.numero || ""), 10) : NaN);

  /** Tema (seção do hinário) de um hino pelo número; null para louvores ou hinos sem número. */
  function temaDoHino(m) {
    const n = numeroDoHino(m);
    return TEMAS_HINARIO.find((t) => n >= t.de && n <= t.ate) || null;
  }

  /** Subtema do hino pelo número (ex.: Jesus Cristo › Nascimento). */
  function subtemaDoHino(m) {
    const t = temaDoHino(m);
    const n = numeroDoHino(m);
    return t ? t.subtemas.find((st) => n >= st.de && n <= st.ate) || null : null;
  }

  /** Assuntos em que o índice indica o hino também (os números entre parênteses). */
  function tambemServeEm(m) {
    const n = numeroDoHino(m);
    if (!n) return [];
    return TEMAS_HINARIO.flatMap((t) => t.subtemas.filter((st) => st.tambem.includes(n)));
  }

  /** O hino entra no assunto `id` (tema ou subtema), pela faixa de números ou por indicação do índice. */
  function hinoNoAssunto(m, id) {
    if (!id) return true;
    const n = numeroDoHino(m);
    if (!n) return false;
    if (!id.includes(":")) {
      const t = TEMAS_HINARIO.find((x) => x.id === id);
      return !!t && ((n >= t.de && n <= t.ate) || t.subtemas.some((st) => st.tambem.includes(n)));
    }
    const st = TEMAS_HINARIO.flatMap((t) => t.subtemas).find((x) => x.id === id);
    return !!st && ((n >= st.de && n <= st.ate) || st.tambem.includes(n));
  }

  /* ------------------------------------------------- montagem à mão */

  /** Renumera os campos fixados ("e:3", "m:1") depois de tirar a vaga `removida` do tipo `prefixo`. */
  function renumerarFixos(culto, prefixo, removida) {
    culto.travados = (culto.travados || []).flatMap((t) => {
      const [p, n] = t.split(":");
      const i = Number(n);
      if (p !== prefixo) return [t];
      if (i === removida) return [];
      return [`${p}:${i > removida ? i - 1 : i}`];
    });
  }

  /** Mais uma vaga de pessoa no culto (ex.: um vocal a mais). Devolve o índice da vaga. */
  function adicionarVaga(culto, funcao) {
    culto.equipe.push({ funcao, pessoaId: null });
    return culto.equipe.length - 1;
  }

  function removerVaga(culto, si) {
    culto.equipe.splice(si, 1);
    renumerarFixos(culto, "e", si);
  }

  /** Mais uma música no culto, no fim da lista. Devolve a posição. */
  function adicionarMusica(culto, tipo) {
    culto.musicas.push({ tipo, id: null });
    ordenarLiturgia(culto);
    // a vaga nova é a última vazia do seu tipo
    for (let k = culto.musicas.length - 1; k >= 0; k--) if (culto.musicas[k].tipo === tipo && !culto.musicas[k].id) return k;
    return culto.musicas.length - 1;
  }

  /**
   * Leva para a liturgia as escalas já feitas (só os cultos que ainda vão acontecer): Salmos e Hinos antes
   * dos louvores; tantas vagas de cada tipo quantas o culto pede (vagas vazias ou sorteadas sobrando saem,
   * as fixadas à mão ficam); o trinitário em 1º; e as vagas vazias sorteadas. Devolve quantos cultos mudaram.
   */
  function aplicarLiturgia(state, escala, hoje, rand) {
    rand = rand || Math.random;
    let mudaram = 0;
    escala.cultos.forEach((culto, ci) => {
      if (culto.data < hoje || liderMusical(escala, culto)) return;
      const antes = JSON.stringify([culto.musicas, culto.travados]);
      ordenarLiturgia(culto);
      const cfg = porId(state.cultos, culto.cultoId);
      const quer = cfg && !culto.avulso ? cfg.musicas || {} : null;
      const fixo = () => new Set(culto.travados || []);
      if (quer) {
        for (const tipo of ["hino", "louvor"]) {
          const alvo = Number(quer[tipo]) || 0;
          while (culto.musicas.filter((v) => v.tipo === tipo).length < alvo) adicionarMusica(culto, tipo);
          while (culto.musicas.filter((v) => v.tipo === tipo).length > alvo) {
            const ks = culto.musicas.map((v, k) => k).filter((k) => culto.musicas[k].tipo === tipo && !fixo().has(`m:${k}`));
            if (!ks.length) break;
            removerMusica(culto, ks[ks.length - 1]);
          }
        }
      }
      // O trinitário vai para o 1º lugar; sem nenhum, a 1ª vaga (se não foi fixada) é sorteada de novo.
      const hinos = culto.musicas.map((v, k) => k).filter((k) => culto.musicas[k].tipo === "hino");
      const exig = hinos.length ? exigidasDaVaga(state, culto, hinos[0]) : [];
      const serve = (k) => { const m = porId(state.musicas, culto.musicas[k].id); return !!m && exig.every((t) => (m.tags || []).includes(t)); };
      if (hinos.length && !serve(hinos[0])) {
        const outro = hinos.slice(1).find(serve);
        if (outro !== undefined) for (let k = outro; k > hinos[0]; k--) moverMusica(culto, k, -1);
        else if (!fixo().has(`m:${hinos[0]}`)) culto.musicas[hinos[0]].id = null;
      }
      culto.musicas.forEach((v, k) => { if (!v.id && !fixo().has(`m:${k}`)) sortearCampo(state, escala, ci, `m:${k}`, rand); });
      if (JSON.stringify([culto.musicas, culto.travados]) !== antes) mudaram++;
    });
    sincronizarEscala(escala);
    return mudaram;
  }

  function removerMusica(culto, k) {
    culto.musicas.splice(k, 1);
    renumerarFixos(culto, "m", k);
  }

  /** Tira todas as pessoas e músicas da escala (para montar do zero), mantendo os cultos e as vagas. */
  function esvaziarEscala(escala) {
    for (const c of escala.cultos) {
      c.equipe.forEach((s) => { s.pessoaId = null; });
      c.musicas.forEach((m) => { m.id = null; });
      c.travados = [];
    }
    escala.aMao = true;
    return sincronizarEscala(escala);
  }

  function validarEscala(state, escala) {
    const avisos = [];
    const intervalo = ((state.regras && state.regras.intervaloMusicaSemanas) || 0) * 7;
    escala.cultos.forEach((culto, ci) => {
      if (liderMusical(escala, culto)) return; // tudo o que vale para o líder vale para ele
      const push = (nivel, campo, msg) => avisos.push({ ci, campo, nivel, msg });
      // Com músicas próprias, a equipe é a do líder (avisada lá); aqui só as músicas.
      if (!liderDe(escala, culto)) culto.equipe.forEach((s, si) => {
        const campo = `e:${si}`;
        const funcao = nomeFuncao(state, s.funcao);
        // Com a regra "só quem pode", a vaga vazia está esperando alguém marcar "posso": não é um erro.
        if (!s.pessoaId) return soQuemPode(state) ? push("espera", campo, `${funcao}: aguardando quem marque "posso"`) : push("erro", campo, `${funcao}: ninguém escalado`);
        const p = porId(state.pessoas, s.pessoaId);
        if (!p) return push("erro", campo, `${funcao}: pessoa removida da equipe`);
        const disp = disponivelNoCulto(state, escala, culto, p.id);
        if (indisponivelEm(p.indisponivel, culto.data) || disp === "nao") push("erro", campo, `${p.nome} não pode nesta data`);
        else if (disp !== "sim" && soQuemPode(state)) push("alerta", campo, `${p.nome} não marcou que pode neste dia`);
        if (nivelFuncao(p, s.funcao) === "apoio") push("alerta", campo, `${p.nome} só apoia em ${funcao.toLowerCase()}`);
        if (!(state.regras && state.regras.permitirAcumular) && culto.equipe.some((o, i) => i < si && o.pessoaId === s.pessoaId)) {
          push("alerta", campo, `${p.nome} está em duas funções`);
        }
      });
      culto.musicas.forEach((vaga, k) => {
        const campo = `m:${k}`;
        if (!vaga.id) return push("erro", campo, `${nomeTipo(vaga.tipo)}: falta escolher a música`);
        const m = porId(state.musicas, vaga.id);
        if (!m) return push("erro", campo, "Música removida do repertório");
        const faltam = exigidasDaVaga(state, culto, k).filter((t) => !(m.tags || []).includes(t));
        const momento = momentoDaMusica(culto, k);
        if (faltam.length) push("erro", campo, momento.id === "trinitario"
          ? `O 1º Salmos e Hinos precisa ser ${faltam.map((t) => nomeTag(state, t)).join(" e ")} (${rotuloMusica(m)} não está marcado)`
          : `${rotuloMusica(m)} não está marcada como ${faltam.map((t) => nomeTag(state, t)).join(" e ")}`);
        const antes = escala.cultos.find((outro, cj) => cj < ci && !liderMusical(escala, outro) && Math.abs(diasEntre(outro.data, culto.data)) < intervalo && outro.musicas.some((x) => x.id === vaga.id));
        if (antes) push("alerta", campo, `${rotuloMusica(m)} repete a de ${formatarData(antes.data, "dia")}`);
      });
    });
    return avisos;
  }

  /* ----------------------------------------------------------- resumos */

  /**
   * Músicas tocadas entre `inicio` e `fim` (só os cultos até `hoje`): por música, quantas vezes e em
   * quais cultos. O culto que só repete as músicas de outro conta uma vez; a noite com músicas
   * próprias conta à parte. Mais tocadas primeiro.
   */
  function musicasTocadas(state, inicio, fim, hoje) {
    const ate = hoje && hoje < fim ? hoje : fim;
    const mapa = new Map();
    const cultos = [];
    for (const e of state.escalas || []) {
      for (const c of e.cultos || []) {
        if (c.data < inicio || c.data > ate || liderMusical(e, c)) continue;
        const ids = [...new Set((c.musicas || []).map((v) => v.id).filter((id) => id && porId(state.musicas, id)))];
        if (!ids.length) continue;
        cultos.push({ data: c.data, hora: c.hora || "", nome: c.nome, musicas: ids });
        for (const id of ids) {
          const x = mapa.get(id) || { musica: porId(state.musicas, id), vezes: 0, cultos: [] };
          x.vezes++;
          x.cultos.push({ data: c.data, hora: c.hora || "", nome: c.nome });
          mapa.set(id, x);
        }
      }
    }
    const ordemCulto = (a, b) => `${a.data}${a.hora}`.localeCompare(`${b.data}${b.hora}`);
    cultos.sort(ordemCulto);
    const musicas = [...mapa.values()].map((x) => Object.assign(x, { cultos: x.cultos.sort(ordemCulto) }))
      .sort((a, b) => b.vezes - a.vezes || rotuloMusica(a.musica).localeCompare(rotuloMusica(b.musica), "pt-BR", { numeric: true }));
    return { inicio, fim: ate, musicas, cultos };
  }

  function resumoPessoas(state, escala) {
    const linhas = new Map();
    for (const p of state.pessoas || []) if (p.ativo !== false) linhas.set(p.id, { pessoa: p, total: 0, funcoes: {} });
    for (const c of escala.cultos) {
      if (liderDe(escala, c)) continue;
      for (const s of c.equipe) {
        const l = linhas.get(s.pessoaId);
        if (!l) continue;
        l.total++;
        l.funcoes[s.funcao] = (l.funcoes[s.funcao] || 0) + 1;
      }
    }
    return [...linhas.values()].sort((a, b) => b.total - a.total || a.pessoa.nome.localeCompare(b.pessoa.nome));
  }

  /** A equipe agrupada por função: [{ funcao, vagas: [{ si, pessoaId }] }]. */
  function equipePorFuncao(culto) {
    const grupos = [];
    culto.equipe.forEach((s, si) => {
      let g = grupos.find((x) => x.funcao === s.funcao);
      if (!g) grupos.push((g = { funcao: s.funcao, vagas: [] }));
      g.vagas.push({ si, pessoaId: s.pessoaId });
    });
    return grupos;
  }

  /** Texto pronto para colar no WhatsApp (negrito com *, itálico com _). */
  /* ------------------------------------------------- lista de louvores */

  /**
   * Louvores (cânticos, sem os Salmos e Hinos) do rodízio, em ordem alfabética, com os dias em que foram
   * tocados nos últimos `dias` dias (escalas e "última vez") e o próximo dia programado.
   */
  function listaLouvores(state, hoje, dias) {
    const desde = somarDias(hoje, -Math.max(1, Number(dias) || 30) + 1);
    const usos = {};
    const marcar = (id, data) => {
      const u = (usos[id] = usos[id] || { tocadas: [], ultima: null, proxima: null });
      if (data > hoje) { if (!u.proxima || data < u.proxima) u.proxima = data; return; }
      if (!u.ultima || data > u.ultima) u.ultima = data;
      if (data >= desde && !u.tocadas.includes(data)) u.tocadas.push(data);
    };
    for (const m of state.musicas || []) if (m.ultimaVez) marcar(m.id, m.ultimaVez);
    for (const e of state.escalas || []) for (const c of e.cultos || []) for (const v of c.musicas || []) if (v.id) marcar(v.id, c.data);
    return (state.musicas || [])
      .filter((m) => m.tipo === "louvor" && m.ativo !== false)
      .sort((a, b) => normalizar(a.titulo).localeCompare(normalizar(b.titulo), "pt-BR"))
      .map((m) => {
        const u = usos[m.id] || { tocadas: [], ultima: null, proxima: null };
        return { musica: m, tocadas: u.tocadas.sort(), ultima: u.ultima, proxima: u.proxima };
      });
  }

  /** A mesma lista em texto para o WhatsApp: ✅ nos louvores tocados no período. */
  function textoListaLouvores(state, hoje, dias, opcoes) {
    const o = opcoes || {};
    const lista = listaLouvores(state, hoje, dias);
    const tocados = lista.filter((x) => x.tocadas.length).length;
    const igreja = (state.igreja && state.igreja.nome) || "";
    const linhas = [
      `*Louvores do ministério${igreja ? ` · ${igreja}` : ""}*`,
      `_✅ = tocado nos últimos ${dias} dias (${formatarData(somarDias(hoje, -dias + 1), "curta")} a ${formatarData(hoje, "curta")}) · ${tocados} de ${lista.length}_`,
      "",
    ];
    for (const x of lista) {
      const m = x.musica;
      const vezes = x.tocadas.length > 1 ? ` (${x.tocadas.length}×)` : "";
      linhas.push(`${x.tocadas.length ? "✅" : "▫️"} ${m.titulo}${m.autor ? ` — ${m.autor}` : ""}${vezes}`);
      if (o.links && m.link) linhas.push(`   ${m.link}`);
    }
    if (o.link) linhas.push("", `Lista completa, com links para ouvir: ${o.link}`);
    return linhas.join("\n").trim();
  }

  function textoWhatsApp(state, escala, opcoes) {
    opcoes = opcoes || {};
    const nomeMusica = (vaga) => {
      const m = porId(state.musicas, vaga.id);
      return `${m ? rotuloMusica(m) : "a definir"}${opcoes.links && m && m.link ? ` ${m.link}` : ""}`;
    };
    // Na ordem da liturgia: Trinitário, Ofertório e os louvores numerados.
    const musicasNaLiturgia = (culto) => {
      const linhas = [];
      let n = 0;
      let atual = "";
      culto.musicas.forEach((v, k) => {
        const momento = momentoDaMusica(culto, k);
        if (momento.id === "trinitario" || momento.id === "ofertorio") return linhas.push(`*${momento.nome}:* ${nomeMusica(v)}`);
        // Na semana, Salmos e Hinos e louvores numerados, cada grupo com o seu título.
        const grupo = momento.id === "louvor" ? "Louvor" : "Salmos e Hinos";
        if (grupo !== atual) { linhas.push(`*${grupo}:*`); atual = grupo; n = 0; }
        linhas.push(`${++n}. ${nomeMusica(v)}`);
      });
      return linhas;
    };
    const igreja = (state.igreja && state.igreja.nome) || "";
    // Com `opcoes.data`, só os cultos daquele dia (ex.: só a quinta ou só o domingo).
    const linhas = [`*${escala.titulo}*${igreja ? ` · ${igreja}` : ""}`];
    if (!opcoes.data) linhas.push(`_${formatarPeriodo(escala.inicio, escala.fim)}_`);
    for (const c of escala.cultos) {
      if (liderDe(escala, c)) continue; // sai junto com o culto líder
      if (opcoes.data && c.data !== opcoes.data) continue;
      const seguidores = escala.cultos.filter((x) => liderDe(escala, x) === c);
      const todos = [c, ...seguidores];
      // Cabeçalho do dia em destaque: quem lê no WhatsApp acha logo o seu culto.
      const dia = DIAS[diaSemana(c.data)];
      const diaCheio = `${dia}${diaSemana(c.data) % 6 ? "-feira" : ""}`.toUpperCase();
      const titulo = c.avulso ? `${c.nome.toUpperCase()} · ${diaCheio}` : `CULTO DE ${diaCheio}`;
      linhas.push("", "━━━━━━━━━━━━━━", `📅 *${titulo} · ${formatarData(c.data, "curta")}*`,
        `_${todos.map((x) => (x.hora ? `${x.nome} · ${x.hora}` : x.nome)).join("  |  ")}_`);
      for (const g of equipePorFuncao(c)) {
        const nomes = g.vagas.map((v) => (porId(state.pessoas, v.pessoaId) || {}).nome || "a definir");
        linhas.push(`${nomeFuncao(state, g.funcao)}: ${nomes.join(", ")}`);
      }
      if (c.musicas.length) linhas.push("", "🎵 Músicas", ...musicasNaLiturgia(c));
      for (const s of seguidores) {
        if (s.musicas.map((m) => m.id).join() === c.musicas.map((m) => m.id).join()) continue;
        linhas.push("", s.musicasProprias ? `🎵 Músicas às ${s.hora || s.nome}` : `Ordem às ${s.hora || s.nome}:`, ...musicasNaLiturgia(s));
      }
      for (const x of todos) if (x.obs) linhas.push(`Obs.${todos.length > 1 ? ` (${x.hora})` : ""}: ${x.obs}`);
    }
    return linhas.join("\n");
  }

  /* ------------------------------------------------------- importação */

  /** Converte nomes de etiquetas digitados ("Trinitário, cruz") em ids existentes. */
  function lerTags(state, texto) {
    const ids = [];
    for (const parte of String(texto || "").split(/[,/|]+/)) {
      const n = normalizar(parte).replace(/\s+/g, "-");
      if (!n) continue;
      const t = (state.tags || []).find((x) => x.id === n || normalizar(x.nome).replace(/\s+/g, "-") === n || normalizar(x.nome).startsWith(n));
      if (t && !ids.includes(t.id)) ids.push(t.id);
    }
    return ids;
  }

  function lerTipo(texto) {
    const n = normalizar(texto).replace(/\.$/, "");
    if (["sl", "salmo", "salmos", "h", "hino", "hinos", "sh", "salmos e hinos"].includes(n)) return "hino";
    if (["l", "louvor", "louvores", "c", "cantico", "canticos"].includes(n)) return "louvor";
    return null;
  }

  /**
   * Lê uma lista colada (do Word, Excel ou WhatsApp). Cada linha pode ser:
   *   "245"  ·  "12 - Santo! Santo! Santo!"  ·  "Hino; 30; Castelo Forte; trinitário"
   *   "Louvor<TAB>Porque Ele vive<TAB>cristocêntrico"  ·  "Isaías 53 - https://youtu.be/…"
   */
  function lerListaMusicas(state, texto, padrao) {
    padrao = padrao || {};
    const saida = [];
    for (const bruta of String(texto || "").split(/\r?\n/)) {
      const linha = bruta.trim();
      if (!linha) continue;
      let partes = linha.split(/\t|;/).map((p) => p.trim());
      let tipo = padrao.tipo || "hino";
      let numero = "";
      let tags = [];
      let autor = "";
      let link = "";
      if (partes.length > 1 && lerTipo(partes[0])) {
        tipo = lerTipo(partes[0]);
        partes = partes.slice(1);
      }
      if (partes.length > 1 && /^\d+[a-z]?$/i.test(partes[0])) numero = partes.shift();
      let titulo = partes.shift() || "";
      const url = titulo.match(/\s*[-–—]?\s*(https?:\/\/\S+)\s*$/i);
      if (url) {
        link = url[1];
        titulo = titulo.slice(0, url.index).trim();
      }
      if (!numero && /^\d+[a-z]?$/i.test(titulo)) {
        numero = titulo; // "245": hino só com o número
        titulo = "";
      }
      if (!numero) {
        const m = titulo.match(/^(?:(?:SH|Hino|Salmo|Sl|nº|n\.?)\s*)?(\d+[a-z]?)\s*[-–—.:)]\s*(.+)$/i);
        if (m) {
          numero = m[1];
          titulo = m[2];
        }
      }
      for (const p of partes) {
        if (/^https?:\/\//i.test(p)) { link = link || p; continue; }
        const lidas = lerTags(state, p);
        if (lidas.length) tags = tags.concat(lidas.filter((t) => !tags.includes(t)));
        else if (!autor) autor = p;
      }
      (padrao.tags || []).forEach((t) => { if (!tags.includes(t)) tags.push(t); });
      titulo = titulo.replace(/\s*[-–—]\s*$/, "");
      if (!titulo && !numero) continue;
      saida.push({ id: novoId("m"), tipo, numero, titulo, autor, link, tags, tom: "", ativo: true, obs: "", ultimaVez: "" });
    }
    return saida;
  }

  /* ---------------------------------------------------------- migração */

  /**
   * Leva dados salvos por versões anteriores para o formato atual (sem
   * liturgia nem oficiais: cada culto tem só equipe e músicas) e completa
   * campos novos.
   */
  /** Grupos da visão "Para escolher": músicas que cantam a Bíblia, a cruz e a obra de Cristo, a pessoa de Cristo e a graça. */
  const GRUPOS_ESCOLHER = [
    { id: "biblia", nome: "Cantam a Bíblia", explica: "A letra segue de perto um texto das Escrituras." },
    { id: "cruz", nome: "A cruz e a obra de Cristo", explica: "O sacrifício de Cristo, o sangue, a redenção e a Ceia." },
    { id: "cristo", nome: "A pessoa de Cristo, a ressurreição e a graça", explica: "Quem Cristo é, a vitória sobre a morte e a salvação pela graça." },
  ];
  function grupoParaEscolher(m) {
    const t = (m && m.tags) || [];
    if (t.includes("biblica")) return "biblia";
    if (!(t.includes("cristocentrico") && t.includes("doutrinario"))) return null;
    return t.includes("cruz") || t.includes("ceia") ? "cruz" : "cristo";
  }

  function migrar(state, base, repertorioBase) {
    state = state || {};
    const s = Object.assign({}, base, state);
    for (const k of ["funcoes", "tags", "pessoas", "musicas", "cultos", "escalas", "respostas"]) {
      if (!Array.isArray(s[k])) s[k] = (base && base[k]) || [];
    }
    s.regras = Object.assign({}, base && base.regras, state.regras);
    s.igreja = Object.assign({}, base && base.igreja, state.igreja);
    s.musicas = s.musicas.map((m) => Object.assign({ tags: [], ativo: true, link: "", ultimaVez: "", obs: "", autor: "", tom: "", numero: "" }, m, { tipo: m.tipo === "louvor" ? "louvor" : "hino" }));
    s.pessoas = s.pessoas.map((p) => Object.assign({ funcoes: [], apoio: [], cultos: [], indisponivel: [], ativo: true, obs: "" }, p));
    const liturgias = state.liturgias || [];
    const soLouvor = (tipos) => (tipos || []).length > 0 && (tipos || []).every((t) => t === "louvor");
    s.cultos = s.cultos.map((c) => {
      if (c.musicas) return c;
      // Quantas músicas de cada tipo a liturgia antiga pedia.
      const lit = porId(liturgias, c.liturgiaId);
      let musicas = (porId(base && base.cultos, c.id) || {}).musicas || { hino: 1, louvor: 2 };
      if (lit) {
        musicas = { hino: 0, louvor: 0 };
        for (const it of lit.itens || []) if (it.tipo === "musica") musicas[soLouvor(it.tipos) ? "louvor" : "hino"] += Number(it.qtd) || 1;
      }
      const novo = Object.assign({}, c, { musicas: Object.assign({}, musicas) });
      delete novo.liturgiaId;
      return novo;
    });
    const tipoMusica = (id) => ((porId(s.musicas, id) || {}).tipo === "louvor" ? "louvor" : "hino");
    s.escalas = s.escalas.map((e) => Object.assign({}, e, {
      cultos: (e.cultos || []).map((c) => {
        if (Array.isArray(c.musicas)) return c;
        const musicas = (c.liturgia || []).filter((it) => it.tipo === "musica").flatMap((it) =>
          (it.musicas || []).map((id) => ({ tipo: id ? tipoMusica(id) : (soLouvor(it.tipos) ? "louvor" : "hino"), id: id || null })));
        const novo = Object.assign({}, c, { musicas, travados: (c.travados || []).filter((t) => t.startsWith("e:")) });
        delete novo.liturgia;
        delete novo.liturgiaId;
        return novo;
      }),
    }));
    for (const e of s.escalas) {
      if (e.cultos.some((c) => c.acompanha === undefined)) vincularCultos(s, e);
      sincronizarEscala(e);
    }
    // Versão 3: completa os Salmos e Hinos da seção Trindade (números e títulos).
    // Versão 4: acrescenta os hinos da coletânea da igreja e preenche número e título que faltavam.
    if ((Number(state.versao) || 0) < 4 && repertorioBase) {
      for (const m of repertorioBase) {
        if (m.tipo !== "hino") continue;
        const atual = porId(s.musicas, m.id) || (m.numero ? s.musicas.find((x) => x.tipo === "hino" && String(x.numero) === String(m.numero)) : null);
        if (!atual) {
          s.musicas.push(Object.assign({}, m));
          continue;
        }
        if (!atual.titulo && m.titulo) atual.titulo = m.titulo;
        if (!String(atual.numero || "").trim() && m.numero) atual.numero = m.numero;
        if (/a confirmar/i.test(atual.obs || "")) atual.obs = m.obs;
      }
    }
    // Versão 6: liturgia (1º Salmos e Hinos trinitário, 2º do ofertório, depois 2 louvores). Os cultos
    // que estavam com o padrão antigo (1 Salmos e Hinos + 3 louvores) passam a 2 + 2.
    if ((Number(state.versao) || 0) < 6) {
      s.regras.primeiroHinoTags = s.regras.primeiroHinoTags || (s.regras.soleneTagsHinario && s.regras.soleneTagsHinario.length ? s.regras.soleneTagsHinario.slice() : ["trinitario"]);
      s.cultos = s.cultos.map((c) => (c.musicas && Number(c.musicas.hino) === 1 && Number(c.musicas.louvor) === 3 ? Object.assign({}, c, { musicas: { hino: 2, louvor: 2 } }) : c));
    }
    // Versão 7: entra o hinário completo (nº 1 a 650, de salmosehinos.com.br), fora do rodízio
    // (ativo:false); os hinos já na coletânea só ganham autor e vídeo, se estiverem vazios.
    if ((Number(state.versao) || 0) < 7 && repertorioBase) {
      for (const m of repertorioBase) {
        if (m.tipo !== "hino" || !m.numero) continue;
        const atual = s.musicas.find((x) => x.tipo === "hino" && String(x.numero) === String(m.numero));
        if (!atual) { s.musicas.push(Object.assign({}, m)); continue; }
        if (!atual.autor && m.autor) atual.autor = m.autor;
        if (!atual.link && m.link) atual.link = m.link;
      }
    }
    // Versão 5: o sorteio passa a usar só quem marcou "posso" no dia.
    if ((Number(state.versao) || 0) < 5) {
      s.regras.soQuemPode = true;
      delete s.regras.soQuemRespondeu;
    }
    // Versão 8: marca "Canta a Bíblia" (só acrescenta; nada é removido nem renomeado).
    if ((Number(state.versao) || 0) < 8) {
      if (!s.tags.some((t) => t.id === "biblica")) s.tags = s.tags.concat([{ id: "biblica", nome: "Canta a Bíblia" }]);
      const marcar = (titulo, tags) => {
        const m = s.musicas.find((x) => x.tipo === "louvor" && normalizar(x.titulo) === normalizar(titulo));
        if (m) m.tags = (m.tags || []).concat(tags.filter((t) => !(m.tags || []).includes(t)));
      };
      for (const t of ["Colossenses 1", "Efésios 1", "Isaías 53", "Canção aos filipenses", "Quem nos separará?"]) marcar(t, ["biblica"]);
      marcar("Nenhuma condenação há", ["biblica", "cristocentrico", "doutrinario"]);
    }
    delete s.liturgias;
    delete s.oficiais;
    delete s.exemplo;
    s.versao = 8;
    return s;
  }

  return {
    DIAS, DIAS_CURTOS, MESES, TIPOS_MUSICA,
    parseData, isoData, somarDias, diasEntre, diaSemana, semanaDoMes, fimDoMes,
    formatarData, formatarPeriodo, indisponivelEm,
    criarAleatorio, novoId, porId, normalizar, rotuloMusica, nomeFuncao, nomeTag, nomeTipo,
    nivelFuncao, tagsExigidas, aptaSolene, momentoDaMusica, exigidasDaVaga, ordenarLiturgia, aplicarLiturgia, listarOcorrencias, montarUsos,
    liderDe, vincularCultos, sincronizarCulto, sincronizarEscala,
    candidatosPessoa, candidatosMusica,
    gerarEscala, preencherCulto, adicionarCultoExtra, sortearCampo, sortearCulto, colocarMusica, moverMusica,
    adicionarVaga, removerVaga, adicionarMusica, removerMusica, esvaziarEscala, TEMAS_HINARIO, temaDoHino, subtemaDoHino, tambemServeEm, hinoNoAssunto,
    validarEscala, resumoPessoas, equipePorFuncao, textoWhatsApp,
    lerListaMusicas, lerTags, migrar, liderMusical, tirarCulto, musicasTocadas, grupoParaEscolher, GRUPOS_ESCOLHER,
    respostaDe, disponivelEm, disponivelNoCulto, estadoNoDia, turnoDe, diasDeCulto, soQuemPode,
    listaLouvores, textoListaLouvores,
    cultosParaAdicionar, adicionarMusicaAoCulto, ajustarEscalaComRespostas, cultoEspecial,
    escalaCumprida, escalasAtivas, escalasArquivadas, periodoDeDisponibilidade, idResposta, codigoResposta, textoResposta, lerRespostas,
  };
});
