# Registro por voz no Monk Habit Tracker

**Proposta de primeira versão.** Um toque no macaquinho inicia uma frase em português do Brasil. O Galaxy registra o hábito, mostra o resultado e oferece **Desfazer**, inclusive com o diário fechado e o Mac desligado. O botão de microfone dentro do app Android usa o mesmo fluxo. O Mac recebe os registros pela sincronização local existente.

## Experiência no Galaxy

| Situação | Comportamento previsto |
| --- | --- |
| Primeiro uso | Uma tela curta explica o uso do microfone, pede a permissão e verifica a disponibilidade de português local. |
| Toque no widget | O widget mostra **Ouvindo…** e **Cancelar**. O serviço mantém a notificação de captura enquanto usa o microfone. Um segundo toque durante a sessão não inicia outra captura. |
| Frase clara | O fim da fala encerra a escuta. O resultado final é aplicado uma vez. O widget mostra o hábito, o novo total ou a marcação, e **Desfazer**. |
| Ambiguidade | O widget oferece **Escolher hábito**. Esse toque abre uma janela compacta com as opções e a quantidade já entendida. Cancelar preserva o diário. |
| Silêncio, permissão negada ou reconhecedor indisponível | Encerrar a sessão, indicar o motivo e oferecer a ação pertinente, como tentar novamente, abrir as permissões ou digitar a frase na janela rápida. |
| Mac fora de alcance | O widget confirma assim que a gravação local termina. A operação fica pendente para a próxima conexão. |

O widget usa o macaquinho, uma frase curta de estado e apenas as ações daquele momento. A aparência acompanha o estilo e o modo escolhidos no Android. O áudio é transitório. O diário precisa guardar a ação interpretada, o hábito e a quantidade. A primeira versão assume uma frase por toque e a data local do início da captura.

## Vocabulário inicial

| Frase | Interpretação e resultado esperado |
| --- | --- |
| “Tomei 500 ml de água” | Adicionar 500 ml. Com 1 L anterior e meta de 3 L, mostrar **Água · 1,5 de 3 L**. |
| “Bebi meio litro de água” | Mesma quantidade. Outra sessão intencional acrescenta mais 500 ml. |
| “Fui à academia” ou “treinei” | Marcar o hábito ativo correspondente. Se já estiver feito, responder **Academia já registrada hoje**. |
| “Li dez páginas” | Adicionar 10 páginas ao hábito de leitura. |
| “Estudei meia hora de inglês” | Adicionar 30 minutos ao estudo de inglês. |
| “Estudei meia hora” | Se inglês e faculdade forem candidatos, pedir a escolha e preservar os 30 minutos. |
| “Vou à academia” ou “não fui à academia” | Nenhuma marcação de academia. Tratar intenção futura e negação antes de considerar apelidos. |
| “Não joguei videogame hoje” | Confirmar o hábito de evitar videogame quando estiver ativo e a frase corresponder a ele. |

O interpretador deve consultar os hábitos ativos para a data, com seus IDs, tipos, unidades e apelidos pessoais. Normalizar acentos, números por extenso, vírgula decimal e equivalências de unidade. Só aplicar automaticamente quando houver uma ação válida, um único hábito e, para somas, uma quantidade positiva com unidade compatível. “Um copo” pede o volume se ele não estiver definido.

## Motores a comparar no piloto

Para o modo online opcional, testar **Gemini 3.1 Flash-Lite** recebendo um clipe curto e os IDs, nomes, tipos, unidades e apelidos dos hábitos ativos. Pedir uma saída estruturada com a transcrição e uma decisão entre registrar, esclarecer ou ignorar. O app valida os IDs e as unidades, calcula conversões, persiste a operação e oferece desfazer. Começar com o menor nível de raciocínio adequado e medir a latência. Hospedar a chave em um endpoint autenticado acessível com o Mac desligado. Ativar o envio do áudio somente quando o usuário escolher o modo online. [Modelo e preços](https://ai.google.dev/gemini-api/docs/models/gemini-3.1-flash-lite)

Para o modo offline, comparar o reconhecedor nativo de português com **Whisper Base multilíngue Q5_1**, cujo arquivo pesa 57 MiB, via whisper.cpp. Usar regras locais para transformar a transcrição em ações. Outra composição possível é enviar apenas a transcrição ao Flash-Lite quando o usuário quiser interpretação online. Para uma referência de transcrição remota, Groq oferece Whisper Large V3 Turbo a US$ 0,04/h, com mínimo faturado de dez segundos por pedido. [Pesos dos modelos](https://huggingface.co/ggerganov/whisper.cpp) · [Preços de transcrição da Groq](https://console.groq.com/docs/speech-to-text)

Usar os mesmos 30 clipes de voz em PT-BR nos candidatos, incluindo correções, negações, decimais e nomes de hábitos parecidos. Avaliar acerto exato da ação, hábito, valor e unidade, perguntas de esclarecimento relevantes, registros indevidos e tempo até a resposta. Comparar as duas rotas completas, local e online, antes de escolher o padrão do produto. Os valores e capacidades listados foram consultados em 3 de dezembro de 2026. São referências para planejamento.

## Base de dados e sincronização

Hoje a interface guarda o diário e o pareamento no localStorage da WebView. A função habits lê uma única chave de total por hábito e dia. A sincronização escolhe uma versão vencedora por chave. Um widget nativo precisa consultar a rotina e registrar alterações mesmo antes de a WebView abrir. [Interface Android e Mac](../web/app.js) · [Modelo do diário](../web/model.js) · [Servidor do Mac](../desktop/sync.cjs)

1. **Uma fonte de dados no Android.** Usar SQLite para os dados compartilhados pelo diário, pelo widget e pelo serviço. A WebView usa uma ponte nativa para leitura e escrita. Ao abrir a nova versão pela primeira vez, importar o estado anterior de forma transacional e repetível, incluindo IDs, metas, registros históricos, totais e dados de pareamento. Um widget adicionado antes dessa importação oferece **Concluir configuração**.
2. **Uma operação por comando.** Atribuir um ID à sessão antes de iniciar a escuta. Na transação de confirmação, gravar uma operação com ID único, ID do hábito, dia local, ação e quantidade normalizada. A unicidade protege contra resultados finais repetidos, retries e reenvios. Registrar água em unidades inteiras de ml quando o hábito usa litros. Preservar a precisão das demais unidades. O check é explícito. Receber a mesma confirmação duas vezes mantém o hábito concluído.
3. **Correção manual e desfazer.** Manter o controle atual de editar o total. Para quantidades, a correção manual grava uma nova base absoluta e identifica os acréscimos e cancelamentos já refletidos no valor que o usuário viu ao abrir o formulário. O total parte da base vencedora e aplica a diferença entre as contribuições ativas agora e aquelas incorporadas nessa base. Assim, entram acréscimos offline desconhecidos e saem contribuições posteriormente desfeitas. Entre duas correções manuais concorrentes, vence uma pela ordem determinística de versões já usada pelo diário. Validar a regra com os exemplos de concorrência abaixo e com cancelamentos antes e depois de uma correção. Desfazer referencia o ID da operação original. O cancelamento também tem identidade estável e deve valer mesmo se chegar ao outro aparelho antes da operação que cancela.
4. **Migração e protocolo.** Para cada total legado, usar uma base identificada pela chave histórica de hábito e dia. Se os aparelhos trouxerem versões diferentes dessa chave, aplicar a ordem de versões que o diário já usa. Nunca somar duas importações do mesmo histórico. Versionar a troca com o Mac, pois o validador atual rejeita chaves novas. Se um par estiver desatualizado, manter os dados locais e indicar qual app atualizar. Testar com cópias de diários da versão 0.3 antes de usar dados pessoais.
5. **Envio independente da tela.** Após o registro, tentar sincronizar com o Mac pareado e guardar a pendência em disco até a confirmação. Repetir quando a rede estiver disponível. O estado do widget deve vir do armazenamento local confirmado. A sincronização não pode manter o microfone aberto.

## Ordem de entrega

| Etapa | Entrega | Critério para avançar |
| --- | --- | --- |
| 1. Prova no S23 Ultra | Widget mínimo que escuta uma frase após toque, encerra a captura e mostra a transcrição. Testar o serviço com o diário fechado, a janela rápida e o microfone dentro do app. | Verificar no aparelho o resultado das frases de referência em ambiente silencioso e com ruído leve. Repetir em modo avião para confirmar a disponibilidade real de pt-BR offline. Se faltar o modelo, oferecer instalação onde houver suporte e repetir o teste. |
| 2. Dados compartilhados | Importação do diário e das credenciais, escrita nativa, operações com ID e sincronização compatível no Mac. | Totais antigos, pares e sequências preservados. Retries, concorrência e desfazer cobertos pelos testes. |
| 3. Comandos no app | Botão de microfone, interpretador de ações, apelidos e correção de ambiguidades. | Validar todas as frases da tabela por texto e por voz. Mostrar o sucesso somente após persistir a operação. |
| 4. Widget completo | Ligar o mesmo interpretador e o armazenamento ao widget, com notificação durante a escuta, janela rápida e desfazer. | Registrar com o diário fechado, sobreviver ao encerramento do processo e enviar a operação ao Mac quando ele voltar. Verificar legibilidade nos três estilos, em claro e escuro. |

### Testes de aceite que protegem o histórico

- **Repetição legítima e técnica.** Começando em 1 L, duas falas distintas de 500 ml resultam em 2 L. Reprocessar ambas e sincronizar três vezes mantém 2 L.
- **Desfazer com alteração posterior.** Começando em 1 L, registrar 500 ml no Android e, em outro aparelho, acrescentar 250 ml. Desfazer os 500 ml deixa 1,25 L nos dois.
- **Correção concorrente.** Com 1 L já conhecido nos dois, ajustar manualmente no Mac para 1,2 L enquanto o Galaxy registra mais 500 ml offline. Ao reconectar, esperar 1,7 L. Duas correções manuais da mesma base convergem para a correção vencedora, sem somar as duas diferenças.
- **Check repetido.** Dizer “fui à academia” duas vezes deixa academia marcada. A segunda frase informa que o hábito já estava feito. Ela não cria uma ação de desfazer que retire a primeira marcação.
- **Falha e ambiguidade.** Cancelar, negar permissão, ficar em silêncio, informar unidade incompatível ou abandonar uma escolha entre dois hábitos deixa os totais intactos. O indicador de captura desaparece.
- **Entrega fora de ordem.** Reenviar uma operação após reinício ou receber seu cancelamento primeiro produz o mesmo resultado nos dois aparelhos. Uma captura iniciada antes da meia-noite conserva a data original ao sincronizar no dia seguinte.

### Referências da plataforma

A interação explícita com um widget está entre as exceções documentadas para iniciar um serviço que usa o microfone. A implementação deve pedir a permissão de áudio, declarar o tipo de serviço e encerrar a captura em sucesso, cancelamento ou erro. [Exceções para widgets](https://developer.android.com/develop/background-work/services/fgs/restrictions-bg-start) · [Serviço de microfone](https://developer.android.com/develop/background-work/services/fgs/service-types#microphone)

O Android oferece detecção de reconhecimento local e, nas versões compatíveis, consulta de suporte ao idioma e solicitação de download do modelo. A confirmação de pt-BR offline neste Galaxy depende do teste físico. [SpeechRecognizer](https://developer.android.com/reference/android/speech/SpeechRecognizer)
