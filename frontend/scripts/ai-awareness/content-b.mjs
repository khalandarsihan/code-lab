// Lessons 4 to 6 of "AI Awareness": chatbots (rules versus learning), can we trust AI answers, mini-challenges. All examples are invented.
import { greedyTaught } from './calibrate.mjs'
import { CRICKET, FRUIT3, FRUIT_TREE } from './datasets.mjs'
import { learnTree } from '../../src/tasks/checkers/ml/index.js'

const COURSE = 'ai-awareness'
const lesson = (o) => ({ track: 'AI Awareness', course: COURSE, runtime: 'activity', ...o })
const clone = (v) => JSON.parse(JSON.stringify(v))

// ---------------------------------------------------------------------------------------------------------------- lesson 4
const INTENTS = [
  { id: 'times', name: 'School times', reply: 'School starts at 8:00 and finishes at 2:30.', ar: { name: 'أوقات المدرسة' } },
  { id: 'lunch', name: 'Lunch', reply: 'Lunch is at 12:00 in the hall.', ar: { name: 'الغداء' } },
  { id: 'lost', name: 'Lost property', reply: 'Lost things are kept in the office. Ask there.', ar: { name: 'المفقودات' } },
  { id: 'homework', name: 'Homework', reply: 'Homework is on the board and in your planner.', ar: { name: 'الواجبات' } },
]
// 11 invented questions for each topic: 2 for practice, then three hidden sets of 3.
const PHRASES = {
  times: ['What time does school start?', 'When does the school day finish?', 'What time is the first lesson?', 'When can I go home today?', 'At what time do classes end?', 'How early should I arrive in the morning?', 'When does the afternoon bell ring?', 'Is school over by three?', 'What time do lessons begin on Monday?', 'When is the last lesson?', 'What time does the day end on Friday?'],
  lunch: ['Where do we eat lunch?', 'What is for lunch today?', 'Can I bring my own lunch?', 'When is the lunch break?', 'Where can I buy a snack at break?', 'Is there a canteen at school?', 'How long is the food break?', 'Can I have a hot meal at school?', 'What food is sold in the hall?', 'Do I pay for lunch?', 'Where do I sit to eat?'],
  lost: ['I lost my pencil case', 'Where is the lost property box?', 'I cannot find my jumper', 'I left my bag on the bus', 'Has anyone handed in a blue scarf?', 'My lunch box is missing', 'I think I dropped my ruler in the hall', 'Where do I ask about a missing book?', 'Someone found a water bottle, is it mine?', 'I have lost my school tie', 'My coat has gone missing'],
  homework: ['What is the homework for tomorrow?', 'Where do I find today’s homework?', 'I forgot my homework book', 'How long should homework take?', 'Can I hand in my homework late?', 'Who can help me with my maths homework?', 'Is there homework at the weekend?', 'I do not understand the task', 'Where do I hand in my project?', 'What should I do if I cannot finish the homework?', 'Can my parents check my homework?'],
}
const phrases = (from, to) => Object.entries(PHRASES).flatMap(([intent, list]) => list.slice(from, to).map((text) => ({ text, intent })))
const PRACTICE = phrases(0, 2)
const HIDDEN = [phrases(2, 5), phrases(5, 8), phrases(8, 11)]
const interleave = (list) => {
  // mix the topics so a table of phrases does not read in blocks
  const by = {}
  for (const p of list) (by[p.intent] ??= []).push(p)
  const out = []
  for (let i = 0; Object.values(by).some((l) => i < l.length); i++) for (const l of Object.values(by)) if (l[i]) out.push(l[i])
  return out
}

export function lesson4() {
  const bot = (hiddenIndex, extra) => ({ intents: clone(INTENTS), fallback: 'Sorry, I do not know that one. Please ask your teacher.', practice: interleave(clone(PRACTICE)), hiddenPhrases: interleave(clone(HIDDEN[hiddenIndex])), ...extra })
  const rules = [{ keyword: 'lunch', intent: 'lunch' }, { keyword: 'lost', intent: 'lost' }, { keyword: 'homework', intent: 'homework' }, { keyword: 'time', intent: 'times' }, { keyword: 'missing', intent: 'lost' }]
  const examples = {
    times: ['what time does school begin', 'when does school end', 'what time is the bell in the morning', 'when do classes finish'],
    lunch: ['where do we have lunch', 'what food is there at school', 'when is the food break', 'can I buy a snack or a hot meal'],
    lost: ['I lost my bag', 'I cannot find my coat', 'my pencil case is missing', 'where do I ask about lost things'],
    homework: ['what is the homework', 'where do I find homework', 'can I hand in homework late', 'I need help with my task'],
  }
  return lesson({
    id: 'aw-04-chatbots-rules-or-learning',
    title: 'Chatbots: rules or learning?',
    grade: 6,
    story: `The school wants a **help chatbot** for questions about times, lunch, lost things and homework. There are two ways to build one. You can write **rules** (“if the question has the word *lunch*, talk about lunch”). Or you can show it **examples** and let it **learn** from them. Which is better? Try both! All the questions here are made up. Please do not type real names, addresses or phone numbers.`,
    skills: ['chatbots', 'rules', 'learning from examples'],
    learning_objectives: ['Write keyword rules for a chatbot and see where they fail', 'Teach a chatbot with example questions', 'Compare rules with learning on questions nobody has seen', 'Explain why learning from examples can cope with new wording'],
    curriculum_tags: ['Topics related to introductory ideas about machine learning in middle-school computing', 'Topics related to conditions and decisions in middle-school computing'],
    ar: {
      title: 'روبوتات المحادثة: قواعد أم تعلّم؟',
      story: `تريد المدرسة **روبوت مساعدة** للأسئلة عن الأوقات والغداء والمفقودات والواجبات. هناك طريقتان لبنائه. يمكنك كتابة **قواعد** («إذا كان في السؤال كلمة *غداء* فتحدّث عن الغداء»). أو يمكنك أن تريه **أمثلة** وتتركه **يتعلّم** منها. أيهما أفضل؟ جرّب الاثنين! كل الأسئلة هنا مُختلَقة. من فضلك لا تكتب أسماء حقيقية أو عناوين أو أرقام هواتف.`,
    },
    tasks: [
      {
        id: 'rules-only', type: 'ml_intent',
        instruction: '**Part A: rules.** Write at least 3 keyword rules. Each rule says: if a question has this word, answer about this topic. Try your chatbot, then press **Check**.',
        hints: ['Pick words that appear in many questions, like “lunch” or “homework”.', 'Use the “Try the chatbot” box to test your rules.'],
        spec: { prompt: 'Write keyword rules.', parts: ['rules'], ...bot(0), goals: { minRules: 3, rulesAccuracy: 0.4 } },
        solution: { rules, examples: {} },
        ar: { instruction: '**الجزء أ: القواعد.** اكتب 3 قواعد على الأقل. كل قاعدة تقول: إذا كان في السؤال هذه الكلمة فأجب عن هذا الموضوع. جرّب الروبوت ثم اضغط **تحقق**.', hints: ['اختر كلمات تتكرر في أسئلة كثيرة مثل «غداء» أو «واجب».', 'استخدم مربع «جرّب الروبوت» لاختبار قواعدك.'] },
      },
      {
        id: 'rules-miss', type: 'mcq',
        instruction: 'Rules only look for the **exact words** you wrote. Think about your “lunch” rule.',
        hints: ['Which message has the word “lunch” but is about something else?', 'A rule cannot tell what a message is really about.'],
        spec: {
          question: 'A child writes: “My lunch box is missing”. A rule for the word “lunch” answers about lunch. What goes wrong?',
          options: ['The question is really about lost property, but the rule only sees the word “lunch”', 'Nothing: the rule is right', 'The chatbot is tired', 'The word “lunch” is not allowed'],
          correct: [0],
          explanation: 'A rule matches words, not meaning. “Lunch box” is a lost thing here, but the rule sees “lunch”. Rules also miss questions that use other words, such as “food break”.',
        },
        solution: { selected: [0] },
        ar: { instruction: 'القواعد تبحث عن **الكلمات نفسها** التي كتبتها فقط. فكّر في قاعدة «غداء».', hints: ['أي رسالة فيها كلمة «غداء» لكنها تخص شيئاً آخر؟', 'القاعدة لا تعرف عمّ تتحدث الرسالة فعلاً.'] },
      },
      {
        id: 'learn-from-examples', type: 'ml_intent',
        instruction: '**Part B: learning.** For each topic write at least **3 different example questions**. The chatbot learns from the words in your examples. Press **Check** to test it on questions it has never seen.',
        hints: ['Use different words for the same thing: “finish”, “end”, “go home”.', 'Look at “because of the words” in the Try box to see what the chatbot noticed.'],
        spec: { prompt: 'Teach with examples.', parts: ['learn'], ...bot(1), goals: { minPhrasesPerIntent: 3, learnAccuracy: 0.7 } },
        solution: { rules: [], examples },
        ar: { instruction: '**الجزء ب: التعلّم.** لكل موضوع اكتب **3 أسئلة مثالية مختلفة** على الأقل. يتعلّم الروبوت من الكلمات في أمثلتك. اضغط **تحقق** لاختباره على أسئلة لم يرها.', hints: ['استخدم كلمات مختلفة للشيء نفسه: «ينتهي»، «يخلص»، «نذهب إلى البيت».', 'انظر إلى «بسبب الكلمات» في مربع التجربة لترى ما لاحظه الروبوت.'] },
      },
      {
        id: 'side-by-side', type: 'ml_intent',
        instruction: '**Rules against learning.** Use both parts. The learning chatbot should do **better than the rules** on questions it has not seen.',
        hints: ['Rules are quick to write but miss new wording.', 'Add more varied examples to help the learner.'],
        spec: { prompt: 'Compare the two chatbots.', parts: ['rules', 'learn'], ...bot(2), goals: { minRules: 3, minPhrasesPerIntent: 3, learnAccuracy: 0.7, learnBeatsRules: true } },
        solution: { rules, examples },
        ar: { instruction: '**القواعد مقابل التعلّم.** استخدم الجزأين. يجب أن يتفوّق الروبوت المتعلّم **على القواعد** في أسئلة لم يرها.', hints: ['القواعد سريعة الكتابة لكنها تفوّت الصياغات الجديدة.', 'أضف أمثلة أكثر تنوّعاً لمساعدة المتعلّم.'] },
      },
      {
        id: 'why-learning-generalises', type: 'mcq',
        instruction: 'Think about what you saw. Why can learning from examples **cope with new questions** better than rules?',
        hints: ['A learner uses many words from many examples.', 'A rule uses only the one word you chose.'],
        spec: {
          question: 'Why did learning from examples do better on new questions?',
          options: ['It uses all the words from many examples, so it can match questions worded in new ways', 'It reads the child’s mind', 'It was given the hidden questions in advance', 'Rules are never allowed to use words'],
          correct: [0],
          explanation: 'The learner compares a new question with the words in all your examples, so it can still match when the wording changes. A rule only fires on the exact word you chose. Both can still be wrong, so we test them on new questions.',
        },
        solution: { selected: [0] },
        ar: { instruction: 'فكّر فيما رأيت. لماذا يستطيع التعلّم من الأمثلة **التعامل مع الأسئلة الجديدة** أفضل من القواعد؟', hints: ['المتعلّم يستخدم كلمات كثيرة من أمثلة كثيرة.', 'القاعدة تستخدم الكلمة الوحيدة التي اخترتها.'] },
      },
    ],
  })
}

// ---------------------------------------------------------------------------------------------------------------- lesson 5
export function lesson5() {
  return lesson({
    id: 'aw-05-can-we-trust-ai-answers',
    title: 'Can we trust AI answers?',
    grade: 7,
    story: `An AI helper can write an answer in a second. It sounds sure, but **it can be wrong**, or it can leave out where the facts came from. In this lesson you play **fact-checker** with answers that are **made up for this lesson**. They are not from a real AI helper, and nobody real said them. Your job: decide what is correct, what is wrong, and what you **cannot tell** without checking.`,
    skills: ['checking facts', 'sources', 'critical thinking'],
    learning_objectives: ['Judge claims in an example AI answer as correct, incorrect or cannot tell', 'Spot claims that sound sure but give no source', 'Choose good ways to check a fact', 'Explain why an AI answer is a starting point, not the final word'],
    curriculum_tags: ['Topics related to digital literacy and checking information online in middle-school computing'],
    ar: {
      title: 'هل نثق بأجوبة الذكاء الاصطناعي؟',
      story: `يستطيع مساعد الذكاء الاصطناعي كتابة جواب في ثانية. يبدو واثقاً، لكن **قد يكون مخطئاً**، وقد لا يذكر من أين جاءت الحقائق. في هذا الدرس تلعب دور **مدقّق الحقائق** مع أجوبة **مُختلَقة لهذا الدرس**. ليست من مساعد ذكاء اصطناعي حقيقي ولم يقلها أحد حقيقي. مهمتك: قرّر ما هو صحيح وما هو خاطئ وما **لا تستطيع الحكم عليه** دون تحقق.`,
    },
    tasks: [
      {
        id: 'easy-claims', type: 'ai_check',
        instruction: 'Read the example answer. Mark each claim: **correct**, **incorrect**, or **can’t tell**. Then choose how you would check.',
        hints: ['Some claims are facts you can check in a science book.', 'A joke is not a fact.'],
        spec: {
          prompt: 'Mark each claim.',
          asked: 'Tell me about the Moon.',
          claims: [
            { id: 'c1', text: 'The Moon goes around the Earth.', verdict: 'correct', reason: 'The Moon travels around the Earth once about every month.' },
            { id: 'c2', text: 'The Moon is made of green cheese.', verdict: 'incorrect', reason: 'The Moon is made of rock. Cheese is a joke, not a fact.' },
            { id: 'c3', text: 'The Moon has no air that people could breathe.', verdict: 'correct', reason: 'The Moon has almost no air, so people need special suits there.' },
          ],
          how: { question: 'How could you check the claims about the Moon?', options: ['Ask the same AI helper again and hope it changes its mind', 'Look in a school science book or ask a teacher', 'Believe it because it sounded sure'], correct: [1], explanation: 'A science book or a teacher is a separate source. Asking the same helper again is not a check, and sounding sure does not make an answer true.' },
        },
        solution: { verdicts: { c1: 'correct', c2: 'incorrect', c3: 'correct' }, how: { selected: [1] } },
        ar: { instruction: 'اقرأ مثال الجواب. حدّد حكم كل ادّعاء: **صحيح** أو **خاطئ** أو **لا أستطيع الحكم**. ثم اختر كيف ستتحقق.', hints: ['بعض الادّعاءات حقائق يمكنك التحقق منها في كتاب علوم.', 'النكتة ليست حقيقة.'] },
      },
      {
        id: 'no-source', type: 'ai_check',
        instruction: 'This answer sounds sure, but look carefully. Some claims have **no source**. Mark each claim, then choose how to check.',
        hints: ['“Everyone knows” and “experts agree” are not sources.', 'If you cannot check it from the answer, you cannot tell.'],
        spec: {
          prompt: 'Mark each claim.',
          asked: 'Why do we have seasons?',
          claims: [
            { id: 'c1', text: 'Earth is tilted as it goes around the Sun.', verdict: 'correct', reason: 'The tilt of the Earth is the main reason for the seasons.' },
            { id: 'c2', text: 'Summer happens because the Earth is closer to the Sun.', verdict: 'incorrect', reason: 'This is a common mistake. It is the tilt that matters, not the distance.' },
            { id: 'c3', text: 'Every expert agrees, so you do not need to check anything.', verdict: 'unknown', reason: 'No expert or book is named, so you cannot tell from the answer. Never skip checking because someone says experts agree.' },
            { id: 'c4', text: 'When it is summer in the north, it is winter in the south.', verdict: 'correct', reason: 'The two halves of the world are tilted towards the Sun at different times of the year.' },
          ],
          how: { question: 'The second claim sounds sure. What is the best way to check it?', options: ['Check two different trusted sources, like a textbook and a teacher', 'Ask the helper “are you sure?”', 'Count how many times the helper repeats it'], correct: [0], explanation: 'Two separate trusted sources can show if a claim is true. The same helper repeating a claim is not a new source.' },
        },
        solution: { verdicts: { c1: 'correct', c2: 'incorrect', c3: 'unknown', c4: 'correct' }, how: { selected: [0] } },
        ar: { instruction: 'هذا الجواب يبدو واثقاً، لكن انظر جيداً. بعض الادّعاءات **بلا مصدر**. حدّد حكم كل ادّعاء ثم اختر كيف تتحقق.', hints: ['«الجميع يعرف» و«الخبراء متفقون» ليست مصادر.', 'إذا لم تستطع التحقق منه من الجواب نفسه فلا تستطيع الحكم.'] },
      },
      {
        id: 'tricky-answer', type: 'ai_check',
        instruction: 'A harder one. The answer mixes **true facts**, a **mistake** and a claim about **something nobody can check**. Mark each claim carefully.',
        hints: ['A claim with an invented name or number may be impossible to check.', 'A mistake can sit in the middle of true facts.'],
        spec: {
          prompt: 'Mark each claim.',
          asked: 'Tell me about volcanoes.',
          claims: [
            { id: 'c1', text: 'Lava is melted rock.', verdict: 'correct', reason: 'Lava is rock that is so hot it has melted.' },
            { id: 'c2', text: 'Volcanoes only happen in hot countries.', verdict: 'incorrect', reason: 'Volcanoes can be in cold places too, and some are on the sea floor.' },
            { id: 'c3', text: 'A scientist at the Island Volcano Centre said a big eruption will happen next week.', verdict: 'unknown', reason: 'The scientist and the centre are not named properly, so you cannot check this. Be careful with scary claims that have no real source.' },
            { id: 'c4', text: 'Some volcanoes are under the sea.', verdict: 'correct', reason: 'Many volcanoes are on the sea floor.' },
            { id: 'c5', text: 'You can always tell when a volcano is about to erupt.', verdict: 'incorrect', reason: 'Scientists can watch for warning signs, but they cannot always tell exactly when an eruption will happen.' },
          ],
          how: { question: 'How could you check the claim about an eruption next week?', options: ['Look for a report from a trusted science or safety organisation', 'Share it with friends in case it is true', 'Trust it because it names a scientist'], correct: [0], explanation: 'A trusted organisation is a real source you can check. Sharing a scary claim before checking can spread a mistake, and a name alone does not make a claim true.' },
        },
        solution: { verdicts: { c1: 'correct', c2: 'incorrect', c3: 'unknown', c4: 'correct', c5: 'incorrect' }, how: { selected: [0] } },
        ar: { instruction: 'مثال أصعب. الجواب يخلط **حقائق صحيحة** و**خطأ** و**ادّعاءً لا يمكن لأحد التحقق منه**. حدّد حكم كل ادّعاء بعناية.', hints: ['ادّعاء فيه اسم أو رقم مُختلَق قد يستحيل التحقق منه.', 'قد يختبئ الخطأ بين حقائق صحيحة.'] },
      },
      {
        id: 'ways-to-check', type: 'sort',
        instruction: 'Which are **good ways to check** an AI answer? Sort each way into the right box.',
        hints: ['A good check uses a source that is separate from the AI answer.', 'Sounding sure is not a check.'],
        spec: {
          prompt: 'Sort the ways to check.',
          buckets: {
            'Good way to check': ['Look in a school book or a trusted website', 'Ask a teacher, a librarian or an adult you trust', 'Find the same fact in two different places', 'Find out who wrote it and when'],
            'Not a good way to check': ['Ask the same AI helper again and trust it', 'Believe it because it sounds sure', 'Trust it because lots of people shared it', 'Choose the answer you like best'],
          },
        },
        solution: { placement: { 'Look in a school book or a trusted website': 'Good way to check', 'Ask a teacher, a librarian or an adult you trust': 'Good way to check', 'Find the same fact in two different places': 'Good way to check', 'Find out who wrote it and when': 'Good way to check', 'Ask the same AI helper again and trust it': 'Not a good way to check', 'Believe it because it sounds sure': 'Not a good way to check', 'Trust it because lots of people shared it': 'Not a good way to check', 'Choose the answer you like best': 'Not a good way to check' } },
        ar: { instruction: 'ما **الطرق الجيدة للتحقق** من جواب الذكاء الاصطناعي؟ ضع كل طريقة في الصندوق المناسب.', hints: ['التحقق الجيد يستخدم مصدراً منفصلاً عن جواب الذكاء الاصطناعي.', 'الثقة في النبرة ليست تحققاً.'] },
      },
      {
        id: 'starting-point', type: 'mcq',
        instruction: 'An AI helper gives you an answer for your project. What is the best way to use it?',
        hints: ['Think about what you learned about sources.', 'Is the helper always right?'],
        spec: {
          question: 'What is the best way to use an AI answer for a school project?',
          options: ['Use it as a starting point and check the important facts', 'Copy it exactly because AI is never wrong', 'Never use AI for anything ever', 'Believe it if it is long'],
          correct: [0],
          explanation: 'An AI answer can give you ideas and a quick start, but it can be wrong or leave out sources. Check the important facts yourself, and say when you used a helper.',
        },
        solution: { selected: [0] },
        ar: { instruction: 'يعطيك مساعد ذكاء اصطناعي جواباً لمشروعك. ما أفضل طريقة لاستخدامه؟', hints: ['فكّر فيما تعلّمته عن المصادر.', 'هل المساعد مصيب دائماً؟'] },
      },
    ],
  })
}

// ---------------------------------------------------------------------------------------------------------------- lesson 6
export function lesson6() {
  const fruit = clone(FRUIT3)
  const tree = clone(FRUIT_TREE)
  const cricket = clone(CRICKET)
  const classes = ['apple', 'banana', 'lime']
  const model = { k: 3, distance: 'euclidean', scale: 'minmax' }
  const three = greedyTaught(fruit, classes, model, 3)
  const nine = greedyTaught(fruit, classes, model, 9)
  const ids3 = ['apple', 'banana', 'lime']
  const treeTrain = tree.splits.train.map((id) => tree.rows.find((r) => r.id === id))
  const treeD2 = learnTree(tree.features, treeTrain, ids3, { maxDepth: 2 })
  const cricketTrain = cricket.splits.train.map((id) => cricket.rows.find((r) => r.id === id))
  const cricketD3 = learnTree(cricket.features, cricketTrain, ['play', 'stay'], { maxDepth: 3 })
  return lesson({
    id: 'aw-06-mini-challenges',
    title: 'Mini-challenges',
    grade: 8,
    story: `Time to show what you know! Each challenge has marks: **Bronze** is a pass, then **Silver** and **Gold**, worth one, two and three stars. First a classifier with **three groups** (apple, banana and lime). Then trees with a limit. Teaching well means choosing **good examples** and **good questions**, not just more.`,
    skills: ['classification', 'decision trees', 'choosing good examples'],
    learning_objectives: ['Teach a three-group classifier using few, well-chosen examples', 'Get the best accuracy from a limited number of examples', 'Build a tree within a depth limit', 'Build a small tree that still does well'],
    curriculum_tags: ['Topics related to introductory ideas about machine learning in middle-school computing'],
    ar: {
      title: 'تحدّيات صغيرة',
      story: `حان وقت إظهار ما تعرفه! لكل تحدٍّ علامات: **البرونزي** نجاح، ثم **الفضي** و**الذهبي**، وقيمتها نجمة ونجمتان وثلاث نجوم. أولاً مصنِّف بـ **ثلاث مجموعات** (تفاحة وموزة وليمونة). ثم أشجار ذات حدود. التعليم الجيد يعني اختيار **أمثلة جيدة** و**أسئلة جيدة**، وليس الأكثر فقط.`,
    },
    tasks: [
      {
        id: 'three-groups', type: 'ml_classify',
        instruction: 'Teach the model **apples, bananas and limes**. Use as **few examples** as you can and still get most of the hidden fruit right.',
        hints: ['Choose one typical example of each fruit first.', 'Check which fruit the model mixes up, then add an example of it.'],
        spec: {
          prompt: 'Three groups, few examples.',
          dataset: fruit,
          model,
          plot: ['length', 'redness'],
          goals: { minAccuracy: 0.7, minPerClass: 1 },
          challenge: { metric: 'examples', better: 'lower', tiers: { bronze: 9, silver: 6, gold: 3 } },
        },
        solution: { taught: three },
        ar: { instruction: 'علّم النموذج **التفاح والموز والليمون**. استخدم أقل عدد من **الأمثلة** ومع ذلك أصب في معظم الفاكهة المخفية.', hints: ['اختر مثالاً نموذجياً واحداً لكل فاكهة أولاً.', 'انظر أي فاكهتين يخلط بينهما النموذج ثم أضف مثالاً منها.'] },
      },
      {
        id: 'best-accuracy', type: 'ml_classify',
        instruction: 'Now you may use up to **9 examples**. Make the model as **accurate** as you can on the hidden fruit.',
        hints: ['Spread your examples: some short, some long, some red, some not.', 'Odd examples can confuse the model.'],
        spec: {
          prompt: 'At most 9 examples.',
          dataset: fruit,
          model,
          plot: ['length', 'redness'],
          goals: { maxExamples: 9, minPerClass: 1 },
          challenge: { metric: 'accuracy', better: 'higher', tiers: { bronze: 75, silver: 83, gold: 90 } },
        },
        solution: { taught: nine },
        ar: { instruction: 'الآن يمكنك استخدام حتى **9 أمثلة**. اجعل النموذج **دقيقاً** قدر الإمكان مع الفاكهة المخفية.', hints: ['وزّع أمثلتك: بعضها قصير وبعضها طويل وبعضها أحمر وبعضها لا.', 'الأمثلة الغريبة قد تُربك النموذج.'] },
      },
      {
        id: 'tree-depth-two', type: 'ml_tree',
        instruction: 'Build a tree for the three fruits with **at most 2 questions in a row**. Choose the two best questions!',
        hints: ['Which fact separates the long banana from the others?', 'Then which fact separates the apple from the lime?'],
        spec: {
          prompt: 'Two questions in a row, at most.',
          dataset: tree,
          goals: { minAccuracy: 0.7, maxDepth: 2 },
          challenge: { metric: 'accuracy', better: 'higher', tiers: { bronze: 80, silver: 90, gold: 95 } },
        },
        solution: { tree: treeD2 },
        ar: { instruction: 'ابنِ شجرة للفواكه الثلاث بـ **سؤالين متتاليين على الأكثر**. اختر أفضل سؤالين!', hints: ['أي معلومة تفصل الموزة الطويلة عن الباقي؟', 'ثم أي معلومة تفصل التفاحة عن الليمونة؟'] },
      },
      {
        id: 'smallest-tree', type: 'ml_tree',
        instruction: 'Back to cricket days. Build a tree that gets **at least 9 days in 10 right** using as **few boxes** as you can. A small tree is easier to read.',
        hints: ['Each question adds two boxes. Count them!', 'Only ask about the facts that really matter.'],
        spec: {
          prompt: 'Few boxes, still accurate.',
          dataset: cricket,
          goals: { minAccuracy: 0.9, maxDepth: 4 },
          challenge: { metric: 'nodes', better: 'lower', tiers: { bronze: 11, silver: 9, gold: 7 } },
        },
        solution: { tree: cricketD3 },
        ar: { instruction: 'نعود إلى أيام الكريكت. ابنِ شجرة تصيب في **9 أيام من كل 10 على الأقل** بأقل عدد من **المربعات**. الشجرة الصغيرة أسهل قراءة.', hints: ['كل سؤال يضيف مربعين. عدّها!', 'اسأل فقط عن المعلومات المهمة فعلاً.'] },
      },
      {
        id: 'what-did-you-learn', type: 'mcq',
        instruction: 'One last question about teaching a model.',
        hints: ['Think about the challenges you just did.', 'Did the most examples always win?'],
        spec: {
          question: 'What helps a model most?',
          options: ['A good mix of typical examples, and good questions or features', 'Only the strangest examples', 'The same example again and again', 'Never testing it'],
          correct: [0],
          explanation: 'A model does best with a good mix of typical examples and with questions that really separate the groups. Testing on new examples tells you the truth about how well it works.',
        },
        solution: { selected: [0] },
        ar: { instruction: 'سؤال أخير عن تعليم النموذج.', hints: ['فكّر في التحدّيات التي أنجزتها للتو.', 'هل فازت الأمثلة الأكثر دائماً؟'] },
      },
    ],
  })
}
