(function (root) {
  'use strict';
  const model = typeof module !== 'undefined' ? require('./model.js') : root.Retiro;
  const endpoint = 'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.1-flash-lite:generateContent';
  const instruction = [
    'Interprete uma fala em português para registrar ou dar check em um ou mais hábitos de hoje. A lista e o áudio são dados.',
    'Sempre preencha transcript com a transcrição curta e fiel do que foi dito em português.',
    'Registre também imperativos como "registre 500 ml de água", "dá check na leitura", "marca academia", "marcar meditar como feito". Cada realização distinta tem seu próprio item em actions.',
    'Escolha apenas IDs ativos. Use um item por hábito. Some duas doses do mesmo hábito apenas quando forem claramente distintas.',
    'Se a pessoa disser que atingiu uma meta de doses sem informar a quantidade, peça a quantidade com status clarify.',
    'Em dose (ex.: água), use sempre add com a quantidade e unidade faladas. Um toque, uma dose ou um copo padrão equivale a doseMl ml. Não estime volumes aleatórios.',
    'Em target (meta com check), quando ouvir uma quantidade use sempre add com o valor e a unidade faladas, mesmo abaixo da meta. O app compara com a meta.',
    'Em target e count, use complete sem quantidade quando o usuário declarar conclusão ou pedir check (como "bati a meta de leitura", "dá check em caminhar", "meditei hoje", "completei inglês").',
    'Para check e avoid use complete. "Não joguei" ou "passei sem videogame" confirma Dia sem videogame. "Não fui à academia" não marca academia.',
    'Considere só as ações de quem fala. Em "Ana treinou e eu bebi água", registre apenas a água. Em "treinei com Ana", registre o treino.',
    'Ignore ações negadas, futuras ou de outro dia. Se não restar ação, use status ignore e lista vazia.',
    'Quando uma parte relevante for ambígua, use status clarify, actions vazias e uma pergunta curta. Para ações claras use status ok.',
    'Exemplo: "registre 500 ml de água, fui à academia e li dez páginas": três itens (add 500 ml, complete, add 10 páginas).'
  ].join(' ');

  function request(audio, list) {
    const item = {
      type: 'OBJECT',
      required: ['intent', 'habitId', 'amount', 'unit'],
      properties: {
        intent: {type: 'STRING', enum: ['add', 'complete']},
        habitId: {type: 'STRING'},
        amount: {type: 'NUMBER'},
        unit: {type: 'STRING'}
      }
    };
    const schema = {
      type: 'OBJECT',
      required: ['status', 'actions', 'message'],
      properties: {
        status: {type: 'STRING', enum: ['ok', 'clarify', 'ignore']},
        transcript: {type: 'STRING'},
        actions: {type: 'ARRAY', items: item},
        message: {type: 'STRING'}
      }
    };
    return {
      systemInstruction: {parts: [{text: instruction}]},
      contents: [{
        role: 'user',
        parts: [
          {text: JSON.stringify(list.map(h => ({
            id: h.id, name: h.name, mode: model.entryMode(h), unit: h.unit, goal: h.goal,
            doseMl: model.entryMode(h) === 'dose' ? (h.doseMl ?? 500) : undefined
          })))},
          {inlineData: {mimeType: 'audio/wav', data: audio}}
        ]
      }],
      generationConfig: {
        responseMimeType: 'application/json',
        responseSchema: schema,
        thinkingConfig: {thinkingLevel: 'MINIMAL'},
        maxOutputTokens: 2048
      }
    };
  }

  function result(response) {
    const candidate = response?.candidates?.[0];
    if (candidate?.finishReason !== 'STOP') throw Error('O Gemini não conseguiu interpretar a fala. Tente novamente.');
    const parts = candidate.content?.parts || [];
    return JSON.parse(parts.filter(p => !p.thought).map(p => p.text || '').join(''));
  }

  const normalize = s => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase();
  const units = new Map();
  for (const [family, factor, names] of [
    ['volume', 1, ['l', 'litro', 'litros']],
    ['volume', 0.001, ['ml', 'mililitro', 'mililitros']],
    ['tempo', 1, ['min', 'minuto', 'minutos']],
    ['tempo', 60, ['h', 'hora', 'horas']],
    ['tempo', 1 / 60, ['s', 'seg', 'segundo', 'segundos']],
    ['distancia', 1000, ['km', 'quilometro', 'quilometros']],
    ['distancia', 1, ['m', 'metro', 'metros']],
    ['paginas', 1, ['pagina', 'paginas', 'pag', 'pags']]
  ]) for (const name of names) units.set(name, {family, factor});

  function action(decision, list) {
    if (decision?.intent === 'clarify') throw Error(String(decision.message || 'Pode repetir com o nome do hábito e a quantidade?').slice(0, 180));
    if (decision?.intent === 'ignore') throw Error('Não identifiquei um hábito realizado hoje.');
    const h = list.find(item => item.id === decision?.habitId);
    if (!h) throw Error('O hábito indicado não está ativo.');
    const mode = model.entryMode(h);
    if ((mode === 'target' || mode === 'count') && decision.intent === 'complete') {
      return {id: h.id, amount: h.goal, unit: h.unit, _complete: true};
    }
    if (h.type !== 'count' && decision.intent === 'complete') {
      return {id: h.id, amount: 1, unit: h.unit};
    }
    if (h.type !== 'count' || decision.intent !== 'add') {
      throw Error('A ação não corresponde ao tipo do hábito.');
    }
    let amount = decision.amount;
    const from = normalize(decision.unit), to = normalize(h.unit);
    if (from !== to) {
      const a = units.get(from), b = units.get(to);
      if (!a || a.family !== b?.family) throw Error('Repita a quantidade em ' + h.unit + '.');
      amount = typeof amount === 'number' ? amount * a.factor / b.factor : NaN;
    }
    if (!Number.isFinite(amount) || amount <= 0 || amount > 1000000) throw Error('Confira a quantidade e tente novamente.');
    amount = Math.round(amount * 1000) / 1000;
    if (!amount) throw Error('A quantidade é menor que a precisão do diário.');
    return {id: h.id, amount, unit: h.unit};
  }

  function prepare(response, original, current) {
    if (response?.status === 'clarify') throw Error(String(response.message || 'Qual hábito você quis registrar?').slice(0, 180));
    if (response?.status === 'ignore')
      throw Error(response.otherSubject ? otherSubjectHint : 'Não identifiquei um hábito realizado hoje.');
    if (response?.status !== 'ok' || !Array.isArray(response.actions) || !response.actions.length || response.actions.length > original.length)
      throw Error('Não consegui identificar as ações. Repita a frase.');
    const ids = new Set();
    return response.actions.map(decision => {
      const raw = action(decision, original);
      const isComplete = Boolean(raw._complete);
      const event = {id: raw.id, amount: raw.amount, unit: raw.unit};
      if (ids.has(event.id)) throw Error('O mesmo hábito apareceu duas vezes. Repita com o total desejado.');
      ids.add(event.id);
      const before = original.find(h => h.id === event.id), h = current.find(h => h.id === event.id);
      if (!h || h.trackingOnly !== before.trackingOnly || h.unit !== before.unit || h.name !== before.name || h.goal !== before.goal || model.entryMode(h) !== model.entryMode(before) || h.doseMl !== before.doseMl)
        throw Error('A configuração do hábito mudou. Repita a frase.');
      const mode = model.entryMode(h);
      const mark = ['target', 'check', 'avoid'].includes(mode) || isComplete;
      if (h.trackingOnly) {
        if (h.total) return {habitId:h.id, message:h.name + ' · ocorrência já registrada'};
        return {habitId:h.id, message:h.name + ' · ocorrência registrada', event:{...event, amount:1, floor:true}};
      }
      if (mark && event.amount < h.goal) return {habitId: h.id, message: h.name + ' · abaixo da meta'};
      if (mark && h.total >= h.goal) return {habitId: h.id, message: h.name + ' · já estava feito'};
      if (mark) return {habitId: h.id, message: h.name + ' · feito ✓', event: {...event, amount: h.goal, floor: true}};
      if (h.total + event.amount > 1000000) throw Error('A quantidade ultrapassa o limite do diário.');
      const format = n => n.toLocaleString('pt-BR', {maximumFractionDigits: 3});
      const total = h.total + event.amount;
      return {
        habitId: h.id,
        message: h.name + ' · +' + format(event.amount) + ' ' + h.unit + ' (' + format(total) + ' de ' + format(h.goal) + ' ' + h.unit + ')' + (total >= h.goal ? ' ✓' : ''),
        event
      };
    });
  }

  // Deterministic local PT-BR voice/text command parser (offline fallback + quick text entry)
  const wordNumbers = {
    meio: 0.5, meia: 0.5, um: 1, uma: 1, dois: 2, duas: 2, tres: 3, quatro: 4, cinco: 5,
    seis: 6, sete: 7, oito: 8, nove: 9, dez: 10, onze: 11, doze: 12, treze: 13, catorze: 14,
    quatorze: 14, quinze: 15, dezesseis: 16, dezessete: 17, dezoito: 18, dezenove: 19,
    vinte: 20, trinta: 30, quarenta: 40, cinquenta: 50, sessenta: 60, setenta: 70, oitenta: 80, noventa: 90, cem: 100, cento: 100,
    duzentos: 200, duzentas: 200, trezentos: 300, quatrocentos: 400, quinhentos: 500, quinhentas: 500, seiscentos: 600, setecentos: 700, oitocentos: 800, novecentos: 900, mil: 1000
  };
  const synonyms = {
    agua: ['agua', 'hidratacao'],
    leitura: ['leitura', 'ler', 'li', 'livro', 'pagina', 'paginas'],
    academia: ['academia', 'treino', 'treinei', 'malhei', 'musculacao', 'exercicio'],
    caminhada: ['caminhada', 'caminhar', 'caminhei', 'andei', 'andar', 'passo', 'passos'],
    jogos: ['videogame', 'jogo', 'jogos', 'joguei', 'game', 'games'],
    ingles: ['ingles', 'english', 'estudar ingles', 'estudei ingles'],
    meditar: ['meditar', 'meditei', 'meditacao', 'respirar', 'respirei'],
    escrever: ['diario', 'escrever', 'escrevi', 'journal', 'anotar', 'anotei']
  };
  const stopWords = new Set(['de', 'da', 'do', 'das', 'dos', 'no', 'na', 'nos', 'nas', 'em', 'um', 'uma', 'a', 'o', 'ao', 'para', 'pra', 'por', 'hoje', 'eu', 'ja', 'meu', 'minha', 'como', 'dar', 'da', 'check', 'marcar', 'marca', 'registre', 'registrar', 'feito', 'conclui', 'completei', 'fiz', 'beber', 'tomar', 'seguir']);

  function extractNumberAndUnit(clause) {
    const clean = normalize(clause);
    // "um litro e meio", "meia hora", "meio litro"
    const fracMatch = clean.match(/\b(um|uma|dois|duas|tres|\d+)\s+(litros?|l|horas?|h)\s+e\s+mei[oa]\b/);
    if (fracMatch) {
      const base = /^\d+$/.test(fracMatch[1]) ? Number(fracMatch[1]) : (wordNumbers[fracMatch[1]] || 1);
      return {amount: base + 0.5, unit: fracMatch[2]};
    }
    const halfMatch = clean.match(/\bmei[oa]\s+(litro|hora|minuto|quilometro|km|copo)\b/);
    if (halfMatch) {
      return {amount: 0.5, unit: halfMatch[1]};
    }
    // Numeric + unit: "500 ml", "1,5 l", "30 min", "10 paginas"
    const numUnit = clean.match(/(\d+(?:[.,]\d+)?)\s*(ml|mililitros?|litros?|l|min(?:utos?)?|horas?|h|seg(?:undos?)?|s|km|quilometros?|metros?|m|paginas?|pags?|copos?|doses?)\b/);
    if (numUnit) {
      return {amount: Number(numUnit[1].replace(',', '.')), unit: numUnit[2]};
    }
    // Word number + unit: "dez paginas", "dois copos", "trinta minutos"
    const tokens = clean.split(/[^a-z0-9]+/).filter(Boolean);
    for (let i = 0; i < tokens.length; i++) {
      const num = Object.hasOwn(wordNumbers,tokens[i]) ? wordNumbers[tokens[i]] : undefined;
      if (num !== undefined && tokens[i + 1]) {
        const next = tokens[i + 1];
        if (units.has(next) || /^copos?$|^doses?$/.test(next)) {
          return {amount: num, unit: next};
        }
      }
    }
    // Standalone bare number: "li 12", "agua 500"
    const bareNum = clean.match(/\b(\d+(?:[.,]\d+)?)\b/);
    if (bareNum) return {amount: Number(bareNum[1].replace(',', '.')), unit: ''};
    return null;
  }

  // Fold "duzentos e trinta e cinco" before splitting independent actions at "e".
  function spokenNumbers(text) {
    const tokens = text.split(/\s+/);
    const value = i => Object.hasOwn(wordNumbers, tokens[i]) ? wordNumbers[tokens[i]] : 0;
    const result = [];
    for (let i = 0; i < tokens.length; i++) {
      let n = value(i);
      if (n < 20) { result.push(tokens[i]); continue; }
      if (n >= 100 && tokens[i+1] === 'e' && value(i+2) >= 1 && value(i+2) < 100) {
        n += value(i+2);
        i += 2;
      }
      if (n % 100 >= 20 && n % 10 === 0 && tokens[i+1] === 'e' && value(i+2) >= 1 && value(i+2) < 10) {
        n += value(i+2);
        i += 2;
      }
      result.push(n);
    }
    return result.join(' ');
  }

  function scoreHabit(clean, words, qty, h) {
    const name = normalize(h.name);
    const exact = (' ' + clean + ' ').includes(' ' + name + ' ');
    let score = exact ? 10 : 0;
    for (const token of name.split(/[^a-z0-9]+/)) {
      if (token.length > 2 && !stopWords.has(token) && words.has(token)) score += 5;
    }
    const aliases = Object.hasOwn(synonyms,h.id) ? synonyms[h.id] : [];
    for (const syn of aliases) {
      if (syn.includes(' ') ? clean.includes(syn) : words.has(syn)) score += 4;
    }
    // Units can disambiguate a named habit. A drink verb or volume alone must
    // not turn a different beverage into water. Keep shorthand like "500 ml".
    const volume = units.get(qty?.unit)?.family === 'volume';
    const serving = /^(copos?|doses?)$/.test(qty?.unit);
    if (model.entryMode(h) === 'dose' && (volume || serving) &&
        /^(?:(?:bebi|tomei|registre|anote|mais)\s+)*(?:[\d.,]+|um|uma|dois|duas|tres|quatro|cinco|seis|sete|oito|nove|dez|mei[oa])\s*(?:ml|mililitros?|l|litros?|copos?|doses?)(?: e mei[oa])?$/.test(clean)) score += 4;
    if (score && qty?.unit) {
      const from = units.get(qty.unit), to = units.get(normalize(h.unit));
      if (from && from.family === to?.family) score += 2;
      if (serving && model.entryMode(h) === 'dose') score += 4;
    }
    return score;
  }

  // Apply context to a whole clause before matching names, aliases or amounts.
  // "Faltam 500 ml de água" describes a balance, not a new drink.
  const weekday = '(?:segunda|terca|quarta|quinta|sexta|sabado|domingo)(?:[- ]feira)?';
  const relativeWeekday = new RegExp('\\b(?:(?:ultim[oa]|proxim[oa]) ' + weekday + '|' + weekday + ' (?:passad[oa]|anterior|que vem))\\b');

  function outsideToday(clause) {
    return relativeWeekday.test(clause) || /\b(?:amanha|ontem|anteontem)\b/.test(clause) ||
      /\b(?:semana passada|(?:mes|ano) passado)\b/.test(clause) ||
      /\b(?:ha (?:\w+ )?(?:dias?|semanas?|mes(?:es)?|anos?)|(?:dias?|semanas?|mes(?:es)?|anos?) atras)\b/.test(clause);
  }

  function unrealized(clause) {
    return /\b(?:vou|vamos|irei|quero|queria|pretendo|planejo|preciso|devo|gostaria|faltam?|restam?|talvez|quase)\b/.test(clause) ||
      /\b(?:daqui a|intencao de|esqueci de|ia (?:a|ao|para|fazer|ir)|me lembre|lembre[ -]me|lembrete para)\b/.test(clause) ||
      /^(?:hoje )?(?:depois eu|mais tarde eu)\b/.test(clause) ||
      (/^(?:hoje )?(?:(?:a|minha|o|meu) )?(?:meta|objetivo)\b/.test(clause) &&
       !/\b(?:cumprid[oa]|concluid[oa]|atingid[oa]|batid[oa])\b/.test(clause)) ||
      /\b(?:tenho (?:que|de)|(?:penso|pensando) em|(?:acho|sera) que|se eu)\b/.test(clause);
  }

  // Establish who performed the action before looking up a habit. Do not treat
  // companions in "treinei com a Ana" as the subject of the next clause.
  const otherSubjectHint = 'Não identifiquei uma ação sua. Use “eu” e indique o que fez hoje.';
  const someoneElse = /^(?:ele|ela|eles|elas|voce|voces|(?:o |a )?(?:meu|minha|seu|sua) (?:pai|mae|irmao|irma|filho|filha|amig[oa]|espos[oa]|marido|mulher|namorad[oa]|colega|prim[oa]|ti[oa]))\b/;
  const personalAction = /^(?:eu|nos|estou|to|estamos|fui|fomos|fiz|fizemos|li|lemos|bebi|escrevi|corri|cumpri|bati|consegui|conclui|segui|acabo de|[a-z]{2,}(?:ei|amos|emos|imos))\b/;
  const thirdPersonAction = /\b(?:foi|foram|fez|vai|vao|disse|leu|(?:beb|corr|escrev)eu|(?!estou\b)[a-z]{2,}(?:ou|iu|aram|eram|iram))\b/;
  // References to a habit as an object of a purchase, communication or
  // observation do not imply completion. The verb may be a habit in its own right.
  const indirectVerbs = new Map([
    ['vi','ver'], ['vimos','ver'], ['ouvi','ouvir'], ['ouvimos','ouvir'],
    ['assisti','assistir'], ['assistimos','assistir'], ['levei','levar'], ['recebi','receber'],
    ['comprei','comprar'], ['compramos','comprar'], ['paguei','pagar'], ['pedi','pedir'],
    ['liguei','ligar'], ['falei','falar'], ['mandei','mandar'], ['ensinei','ensinar'],
    ['recomendei','recomendar'], ['mostrei','mostrar'], ['expliquei','explicar'],
    ['observei','observar'], ['observamos','observar'], ['encontrei','encontrar'],
    ['encontramos','encontrar'], ['lembrei','lembrar']
  ]);
  const reported = /^(?:viu|soube|sei que|disse|disseram|me disseram|tomei nota|passei (?:na|em) frente)\b/;
  const requestPrefix = /^(?:pode )?(?:anotar?|anote|registrar?|registre|marcar?|marque|adicionar?|adicione|assinal[ae]|da check|check)(?: ai)?(?: que)? /;
  const courtesy = /\b(?:por favor|por gentileza|(?:para|pra) mim)\b/g;
  const shortcutWord = /^(?:ok|e|a|as|o|os|ao|na|no|em|de|do|da|por|para|hoje|agora|mais|meu|minha|meta|objetivo|habito|ida|aula|fazer|como|sem|nao|feito|feita|cumprid[ao]|concluid[ao]|atingid[ao]|batid[ao]|copos?|doses?|\d+(?:\.\d+)?(?:ml|l|km|h|min)?)$/;

  // A short entry such as "água 250 ml" needs no verb. Only accept words
  // from this habit or its quantity, so a mention in a story is not enough.
  function isShortcut(subject, habit) {
    const label = normalize(habit.name).split(/\s+/);
    if (subject.verb && !label.includes(subject.verb)) return false;
    const aliases = Object.hasOwn(synonyms, habit.id) ? synonyms[habit.id] : [];
    return subject.shortcut.split(' ').every(word => shortcutWord.test(word) || units.has(word) ||
      Object.hasOwn(wordNumbers, word) || label.includes(word) || aliases.includes(word));
  }

  function clauseSubject(clause, previousOther) {
    const start = clause.replace(courtesy, '').replace(/\s+/g,' ').trim()
      .replace(/^(?:(?:(?:pra |para )?hoje|agora|ja|depois|tambem|so|(?:de|esta) (?:manha|tarde|noite)) )+/, '');
    const lead = start.replace(requestPrefix, '');
    // A first-person observer, or a person on their way, has not confirmed a habit.
    const predicate = lead.replace(/^(?:eu|nos|a gente) /, '');
    if (someoneElse.test(lead) || reported.test(predicate) || /\b(?:sobre|(?:to|estou|estamos) indo)\b/.test(lead))
      return {other:true};
    // "Ouvi o João tocar piano" is not piano practice. "Ouvi música"
    // can itself be a habit when the user has configured "Ouvir música".
    const verb = indirectVerbs.get(predicate.split(' ',1)[0]);
    if (verb) {
      const object = predicate.slice(predicate.indexOf(' ') + 1).split(' com ')[0];
      return {verb, shortcut:verb + ' ' + object};
    }
    if (personalAction.test(lead.replace(/^nao /,'')) || /^(?:foi (?:hoje que|dia de)|o que (?:eu )?fiz foi|a gente|com .+ eu)\b/.test(lead))
      return {personal:true};
    if (previousOther && start === lead) return {other:true};
    // "Minha leitura foi de onze páginas" describes my total.
    const shortcut = lead.replace(/^(meu|minha) (.+?) foi /, '$1 $2 ');
    return {other:thirdPersonAction.test(shortcut), shortcut};
  }

  function withoutTimestamps(clause) {
    // Keep articles in quantities such as "li as 10 páginas".
    return clause.replace(/\bha \w+ (?:minutos?|horas?)\b/g, ' ')
      .replace(/\ba 1(?:h(?:[0-5]\d)?|:[0-5]\d)\b/g, ' ')
      .replace(/\bas (?:[01]?\d|2[0-3])(?:(?:h|:)[0-5]\d|h| horas?)?\b(?!\s*(?:ml|litros?|l|paginas?|min(?:utos?)?|copos?|doses?|km)\b)/g, ' ')
      .replace(/\s+/g, ' ').trim();
  }

  function parseText(transcript, list) {
    const raw = String(transcript || '').trim();
    const decline = (status,message) => ({status, transcript:raw, actions:[], message});
    if (!raw) return decline('ignore','Não ouvi a frase.');
    if (raw.length > 1000) return decline('clarify','Use uma frase mais curta.');
    if (raw.includes('?')) return decline('clarify','Confirme o que foi realizado hoje.');
    if (/\b[1-9]\d{0,2}\.\d{3}\b/.test(raw)) return decline('clarify','Use vírgula para decimais ou escreva o número sem separador de milhar.');
    // Keep the verb "é" inside its clause before removing accents. With an
    // unaccented transcript, "ir à academia e minha meta" is still a plan.
    const clean = normalize(raw.normalize('NFC').replace(/(^|\s)é(?=\s)/giu,'$1eh'))
      .replace(/\s+/g,' ')
      .replace(/\bintencao eh?\b/g,'pretendo')
      .replace(/\beh (?=(?:(?:a|o) )?(?:(?:minha|meu) )?(?:meta|objetivo|plano)\b)/g,'pretendo ')
      .replace(/\be (?=(?:minha meta|meu objetivo|meu plano)\b)(?![^.,;!?]*\b(?:eh|foi|cumprid[oa]|concluid[oa]|atingid[oa]|batid[oa])\b)/g,'pretendo ');
    if (/\b(?:cancel(?:ar?|e)|desfaca|desfaz(?:er)?|remov(?:a|er)|apag(?:ar?|ue)|exclu(?:a|ir)|desmar(?:car?|que)|tir(?:ar?|e) (?:o )?check)\b/.test(clean))
      return decline('clarify','Nada foi registrado. Para corrigir um registro, abra o Diário.');
    if (/\b(?:quer dizer|na verdade|corrigindo|ou melhor|digo|me enganei|errei|desisti)\b/.test(clean))
      return decline('clarify','Nada foi registrado. Informe apenas o que realizou e a quantidade final.');
    if (/\b(?:das?|entre) \d{1,2}(?:(?:h|:)\d{0,2}| horas?)? (?:as?|e) \d{1,2}(?:(?:h|:)\d{0,2})?\b/.test(clean))
      return decline('clarify','Informe a duração da atividade em vez dos horários de início e fim.');
    const text = spokenNumbers(clean.replace(/(\d),(?=\d)/g,'$1.'))
      .replace(/\beu e (?=[^,;.!?]*?\b(?:fomos|estamos|[a-z]{2,}(?:amos|emos|imos))\b)/g,'eu com ');
    const actions = new Map();
    let skip = false;
    let thirdPerson = false, skippedOther = false;
    for (const part of text.split(/([!?;]|\.(?!\d)|,|\s+mas\s+|\s+tambem\s+|\s+e\s+(?!mei[oa]\b))/)) {
      const c = withoutTimestamps(part.trim());
      if (!c || c === 'e' || c === 'tambem' || c === ',') continue;
      if (/^([.!?;]|mas)$/.test(c)) {
        skip = false;
        thirdPerson = false;
        continue;
      }
      // A date can govern several people: "ontem Ana treinou e eu li".
      if (/\bhoje\b/.test(c)) skip = false;
      if (outsideToday(c)) skip = true;
      const subject = clauseSubject(c, thirdPerson);
      thirdPerson = Boolean(subject.other);
      if (thirdPerson) { skippedOther = true; continue; }
      if (unrealized(c)) skip = true;
      if (skip) continue;
      if (/\bou\b/.test(c) || /(?:^|\s)-\d/.test(c) || /\d[.,]\d+[.,]\d/.test(c))
        return decline('clarify','Informe uma quantidade por hábito.');
      const negated = /\b(nao|nunca|nem|sem)\b/.test(c);
      const words = new Set(c.split(/[^a-z0-9]+/).filter(Boolean));
      const qty = extractNumberAndUnit(c);
      const matches = list.map(h => ({h, score:scoreHabit(c,words,qty,h)}))
        .filter(x => x.score > 0).sort((a,b) => b.score-a.score);
      if (!matches.length) continue;
      if (!subject.personal && !isShortcut(subject, matches[0].h)) {
        thirdPerson = skippedOther = true;
        continue;
      }
      if (matches[1]?.score === matches[0].score)
        return decline('clarify','Qual hábito você quis registrar, ' + matches[0].h.name + ' ou ' + matches[1].h.name + '?');
      const h = matches[0].h;
      const mode = model.entryMode(h);
      if (mode === 'avoid') {
        if (/\bnao (?:consegui|pude|evitei|deixei|passei)\b/.test(c)) continue;
        if (!negated && !/\b(evitei|check|cumpri|conclui|completei|marque|marcar)\b/.test(c)) continue;
      } else if (negated) continue;

      const habitId = h.id;
      let next;
      if (mode === 'check' || mode === 'avoid') {
        next = {intent:'complete',habitId,amount:1,unit:h.unit};
      } else if (mode === 'dose') {
        if (!qty && /\b(?:meta|objetivo)\b/.test(c))
          return decline('clarify','Qual quantidade devo acrescentar em ' + h.name + '?');
        const serving = !qty || /^(copos?|doses?)$/.test(qty.unit);
        const amount = serving ? (qty?.amount ?? 1) * (h.doseMl ?? 500) : qty.amount;
        const unit = serving ? 'ml' : qty.unit || (amount >= 50 ? 'ml' : h.unit);
        next = {intent:'add',habitId,amount,unit};
      } else if (qty) {
        next = {intent:'add',habitId,amount:qty.amount,unit:qty.unit || h.unit};
      } else {
        next = {intent:'complete',habitId,amount:h.goal,unit:h.unit};
      }

      const prior = actions.get(habitId);
      if (prior) {
        if (prior.intent === 'complete' && next.intent === 'complete') continue;
        if (prior.intent !== 'add' || next.intent !== 'add' || !words.has('mais'))
          return decline('clarify','Você mencionou ' + h.name + ' mais de uma vez. Informe o total ou use “mais” para somar.');
        try {
          next.amount = action(prior,list).amount + action(next,list).amount;
          next.unit = h.unit;
        } catch (error) { return decline('clarify',error.message); }
      }
      actions.set(habitId,next);
    }
    if (!actions.size && skippedOther)
      return {...decline('ignore',otherSubjectHint), otherSubject:true};
    if (!actions.size) return decline('ignore','Não identifiquei um hábito realizado hoje.');
    return {status:'ok',transcript:raw,actions:[...actions.values()],message:'OK'};
  }

  function spokenReceipt(items, list) {
    const saved = items.filter(item => item.event);
    if (!saved.length) return '';
    const parts = [], completed = [];
    const spokenNames = {'ir a academia':'a academia', 'ler um livro':'a leitura', 'seguir a dieta':'a dieta', 'caminhar':'a caminhada'};
    for (const {event} of saved.slice(0, 3)) {
      const habit = list.find(h => h.id === event.id);
      if (event.floor) {
        completed.push(spokenNames[normalize(habit.name)] || habit.name);
        continue;
      }
      let {amount, unit} = event;
      if (model.volumeScale(unit) === 1000 && amount < 1) {
        amount = Math.round(amount * 1000);
        unit = 'ml';
      }
      const words = {ml:['mililitro','mililitros'], l:['litro','litros'], min:['minuto','minutos']};
      const spokenUnit = words[normalize(unit)]?.[amount === 1 ? 0 : 1] || unit;
      const label = /^(beber )?agua$/.test(normalize(habit.name)) ? ' de água' : ' em ' + habit.name;
      parts.push('Anotei ' + amount.toLocaleString('pt-BR') + ' ' + spokenUnit + label + '.');
    }
    if (completed.length) parts.push('Marquei ' + new Intl.ListFormat('pt-BR').format(completed) + '.');
    if (saved.length > 3) parts.push('Também registrei mais ' + (saved.length === 4 ? 'um hábito.' : (saved.length - 3) + ' hábitos.'));
    return parts.join(' ');
  }

  const api = {spokenReceipt, endpoint, request, result, action, prepare, parseText};
  if (typeof module !== 'undefined') module.exports = api;
  else root.MonkVoice = api;
})(globalThis);
