// Lessons 1 to 3 of "AI Awareness": what is AI, teach a classifier, decision trees. All examples are invented.
import { evenTaught, greedyTaught } from './calibrate.mjs'
import { APPLE_PEAR, CRICKET, SHAPES } from './datasets.mjs'
import { learnTree } from '../../src/tasks/checkers/ml/index.js'

const COURSE = 'ai-awareness'
const lesson = (o) => ({ track: 'AI Awareness', course: COURSE, runtime: 'activity', ...o })
const clone = (v) => JSON.parse(JSON.stringify(v))

// ---------------------------------------------------------------------------------------------------------------- lesson 1
export const lesson1 = () => lesson({
  id: 'aw-01-what-is-ai',
  title: 'What is AI?',
  grade: 5,
  story: `Hi, I'm **Bit**, your Code Lab robot! **AI** (artificial intelligence) is computer software that finds patterns in examples and uses them to make guesses. You already meet it every day. In this course the fruit, the cricket days and the chat messages are all **made up**, and there is no real AI helper talking to you: everything runs in your own page.`,
  skills: ['artificial intelligence', 'patterns', 'examples'],
  learning_objectives: ['Tell everyday things that use AI from things that do not', 'Say what some everyday AI tools do', 'Put the steps of how an AI learns in order', 'Explain that AI finds patterns and does not think like a person'],
  curriculum_tags: ['Topics related to introductory ideas about artificial intelligence in middle-school computing'],
  ar: {
    title: 'ما هو الذكاء الاصطناعي؟',
    story: `مرحباً، أنا **بِت** روبوت Code Lab! **الذكاء الاصطناعي** برنامج حاسوبي يجد الأنماط في الأمثلة ويستخدمها ليُخمّن. أنت تقابله كل يوم. في هذه الدورة كل شيء **مُختلَق**: الفاكهة وأيام الكريكت ورسائل المحادثة، ولا يوجد مساعد ذكاء اصطناعي حقيقي يحدّثك، فكل شيء يعمل داخل صفحتك.`,
  },
  tasks: [
    {
      id: 'uses-ai', type: 'sort',
      instruction: 'Does it **use AI**? Sort each thing into the right box. Choose a thing, then press the box. Or drag it.',
      hints: ['AI finds patterns in examples to make guesses.', 'A calculator and a light switch just follow fixed steps.'],
      spec: {
        prompt: 'Sort the everyday things.',
        buckets: {
          'Uses AI': ['A phone keyboard that suggests the next word', 'A music app that suggests songs you might like', 'A voice helper that understands “play a song”', 'A spam filter that sorts junk messages', 'A translation app that turns Arabic into English'],
          'Does not use AI': ['A calculator adding 2 + 2', 'A light switch', 'A paper timetable on the wall', 'A school bell on a timer', 'A torch with a button'],
        },
      },
      solution: { placement: Object.fromEntries([...['A phone keyboard that suggests the next word', 'A music app that suggests songs you might like', 'A voice helper that understands “play a song”', 'A spam filter that sorts junk messages', 'A translation app that turns Arabic into English'].map((i) => [i, 'Uses AI']), ...['A calculator adding 2 + 2', 'A light switch', 'A paper timetable on the wall', 'A school bell on a timer', 'A torch with a button'].map((i) => [i, 'Does not use AI'])]) },
      ar: { instruction: 'هل **يستخدم الذكاء الاصطناعي**؟ ضع كل شيء في الصندوق المناسب. اختر شيئاً ثم اضغط الصندوق، أو اسحبه.', hints: ['الذكاء الاصطناعي يجد الأنماط في الأمثلة ليُخمّن.', 'الآلة الحاسبة ومفتاح الضوء يتبعان خطوات ثابتة فقط.'] },
    },
    {
      id: 'what-it-does', type: 'match',
      instruction: 'Match each AI tool to **what it does**.',
      hints: ['Think about what you would use each tool for.', 'One answer on the right is not used at all.'],
      spec: {
        prompt: 'Match each tool to its job.',
        pairs: [
          { left: 'Spam filter', right: 'Sorts messages into junk and not junk' },
          { left: 'Translation app', right: 'Turns sentences into another language' },
          { left: 'Music suggestions', right: 'Guesses songs you might like' },
          { left: 'Voice helper', right: 'Turns your speech into a command' },
          { left: 'Spelling suggestion', right: 'Guesses the word you mean' },
        ],
        distractors: ['Charges your phone'],
      },
      solution: { matches: { 0: 'Sorts messages into junk and not junk', 1: 'Turns sentences into another language', 2: 'Guesses songs you might like', 3: 'Turns your speech into a command', 4: 'Guesses the word you mean' } },
      ar: { instruction: 'اربط كل أداة ذكاء اصطناعي بـ **ما تفعله**.', hints: ['فكّر فيما تستخدم كل أداة من أجله.', 'إحدى الإجابات في اليمين لا تُستخدم.'] },
    },
    {
      id: 'how-ai-learns', type: 'sort',
      instruction: 'How does an AI learn from examples? Put the steps in order. Use the buttons to move a step up or down.',
      hints: ['First you need examples to learn from.', 'The test comes last, with examples the AI has not seen.'],
      spec: { prompt: 'Put the steps in order.', items: ['Collect lots of examples', 'Give each example a label', 'Let the computer look for patterns', 'Test it on new examples it has not seen'], order: [0, 1, 2, 3] },
      solution: { order: ['Collect lots of examples', 'Give each example a label', 'Let the computer look for patterns', 'Test it on new examples it has not seen'] },
      ar: { instruction: 'كيف يتعلّم الذكاء الاصطناعي من الأمثلة؟ رتّب الخطوات. استخدم الأزرار لتحريك الخطوة.', hints: ['تحتاج أولاً إلى أمثلة يتعلّم منها.', 'الاختبار يأتي أخيراً بأمثلة لم يرها من قبل.'] },
    },
    {
      id: 'not-a-person', type: 'mcq',
      instruction: 'One of these sentences is **true**. Which one?',
      hints: ['Does a spam filter feel happy or sad?', 'AI only knows what its examples showed it.'],
      spec: {
        question: 'Which sentence about AI is true?',
        options: ['AI thinks and feels like a person', 'AI finds patterns in the examples it was given', 'AI is always right', 'AI knows things nobody ever showed it'],
        correct: [1],
        explanation: 'AI does not think or feel. It finds patterns in examples, so it can be wrong, especially for things that were not in its examples.',
      },
      solution: { selected: [1] },
      ar: { instruction: 'إحدى هذه الجمل **صحيحة**. أيّها؟', hints: ['هل يشعر مرشح الرسائل المزعجة بالسعادة أو الحزن؟', 'الذكاء الاصطناعي لا يعرف إلا ما أظهرته أمثلته.'] },
    },
  ],
})

// ---------------------------------------------------------------------------------------------------------------- lesson 2
export function lesson2() {
  const shapes = clone(SHAPES)
  const ap = clone(APPLE_PEAR)
  const m1 = { k: 1, distance: 'euclidean', scale: 'minmax' }
  const m3 = { k: 3, distance: 'euclidean', scale: 'minmax' }
  const shapeSolution = greedyTaught(shapes, ['circle', 'square'], m1, 2)
  const fewSolution = greedyTaught(ap, ['apple', 'pear'], m1, 4)
  const moreSolution = greedyTaught(ap, ['apple', 'pear'], m3, 12)
  // a typical, well-spread teaching for the tricky-example task: three of each in pool order
  const trickyStart = evenTaught(ap, ['apple', 'pear'], 4)
  return lesson({
    id: 'aw-02-teach-a-classifier',
    title: 'Teach a classifier',
    grade: 5,
    story: `A **classifier** puts things into groups, like “apple” or “pear”. You will be the teacher! Put examples into groups, and **Bit's model** learns from exactly the examples you taught. It looks at numbers (like how long and how round a fruit is), not at the pictures. Then it guesses new items it has never seen.`,
    skills: ['classification', 'examples', 'accuracy'],
    learning_objectives: ['Teach a model by putting examples into labelled groups', 'See how the number and the choice of examples change how often the model is right', 'Find an example the model gets wrong and say why'],
    curriculum_tags: ['Topics related to introductory ideas about machine learning in middle-school computing'],
    ar: {
      title: 'علّم مصنِّفاً',
      story: `**المصنِّف** يضع الأشياء في مجموعات، مثل «تفاحة» أو «كمثرى». ستكون أنت المعلّم! ضع الأمثلة في مجموعات، وسيتعلّم **نموذج بِت** من الأمثلة التي علّمتها بالضبط. هو ينظر إلى أرقام (مثل طول الفاكهة واستدارتها) لا إلى الصور. ثم يُخمّن أشياء جديدة لم يرها من قبل.`,
    },
    tasks: [
      {
        id: 'teach-shapes', type: 'ml_classify',
        instruction: 'Teach the model to tell **circles** from **squares**. Put an example in a group: drag it, or choose it and use the menu. Then press **Check**.',
        hints: ['Choose at least one circle and one square.', 'Look at “Why?” to see which taught example the model used.'],
        spec: {
          prompt: 'Teach with just a few examples.',
          dataset: shapes,
          model: m1,
          plot: ['roundness', 'size'],
          goals: { minAccuracy: 0.9, minExamples: 2, maxExamples: 6, minPerClass: 1 },
        },
        solution: { taught: shapeSolution },
        ar: { instruction: 'علّم النموذج أن يميّز **الدوائر** من **المربعات**. ضع مثالاً في مجموعة: اسحبه أو اختره واستخدم القائمة. ثم اضغط **تحقق**.', hints: ['اختر دائرة واحدة ومربعاً واحداً على الأقل.', 'اضغط «لماذا؟» لترى أي مثال معلَّم استخدمه النموذج.'] },
      },
      {
        id: 'few-examples', type: 'ml_classify',
        instruction: 'Now **apples and pears**. They look more alike! Teach with **only a few examples** (at most 4) and see how often the model is right.',
        hints: ['Pick examples that are typical: not too odd.', 'Watch the practice score change as you teach.'],
        spec: {
          prompt: 'At most 4 examples.',
          dataset: ap,
          model: m1,
          plot: ['length', 'roundness'],
          goals: { minAccuracy: 0.7, minExamples: 2, maxExamples: 4, minPerClass: 1 },
        },
        solution: { taught: fewSolution },
        ar: { instruction: 'الآن **التفاح والكمثرى**. إنها أكثر تشابهاً! علّم **بأمثلة قليلة فقط** (4 على الأكثر) وانظر كم مرة يصيب النموذج.', hints: ['اختر أمثلة نموذجية وغير غريبة.', 'راقب نتيجة التدريب وهي تتغيّر أثناء التعليم.'] },
      },
      {
        id: 'more-examples', type: 'ml_classify',
        instruction: 'Teach again, this time with **more examples** (at least 10). Does the model do better on the hidden fruit?',
        hints: ['More examples cover more kinds of apples and pears.', 'Try to include both short and long fruit in each group.'],
        spec: {
          prompt: 'At least 10 examples.',
          dataset: ap,
          model: m3,
          plot: ['length', 'roundness'],
          goals: { minAccuracy: 0.875, minExamples: 10 },
        },
        solution: { taught: moreSolution },
        ar: { instruction: 'علّم مرة أخرى، وهذه المرة **بأمثلة أكثر** (10 على الأقل). هل يتحسّن النموذج مع الفاكهة المخفية؟', hints: ['الأمثلة الأكثر تغطي أنواعاً أكثر من التفاح والكمثرى.', 'حاول أن تضم فاكهة قصيرة وطويلة في كل مجموعة.'] },
      },
      {
        id: 'tricky-example', type: 'ml_classify',
        instruction: 'Bit has already taught the model. Look at the practice items and find a **tricky example**: one the model gets **wrong**. Then press “This is my tricky one”.',
        hints: ['Look for a ✗ next to a practice item.', 'Press “Why?” to see which taught examples it looked at.'],
        spec: {
          prompt: 'Find an example the model gets wrong.',
          dataset: ap,
          model: m3,
          plot: ['length', 'roundness'],
          start: { taught: trickyStart },
          goals: { findWrong: true, minExamples: 4 },
        },
        solution: { taught: trickyStart, picked: ap.splits.test[ap.splits.test.length - 2] },
        ar: { instruction: 'علّم بِت النموذج مسبقاً. انظر إلى عناصر التدريب وابحث عن **مثال صعب**: مثال يخطئ فيه النموذج. ثم اضغط «هذا مثالي الصعب».', hints: ['ابحث عن علامة ✗ بجانب أحد عناصر التدريب.', 'اضغط «لماذا؟» لترى أي أمثلة معلَّمة نظر إليها.'] },
      },
      {
        id: 'why-wrong', type: 'mcq',
        instruction: 'Why did the model get your tricky example **wrong**?',
        hints: ['Remember: the model looks at numbers, not pictures.', 'Which taught examples were the closest?'],
        spec: {
          question: 'Why did the model get the tricky example wrong?',
          options: ['Its numbers looked more like the other group, so the closest taught examples were from that group', 'The model was in a bad mood', 'The picture was drawn badly', 'The model never looks at the examples'],
          correct: [0],
          explanation: 'The model compares numbers with the examples it was taught. An odd apple can look like a pear in numbers, so the nearest taught examples vote for pear. That is why a model needs a good mix of examples, and why it can still be wrong.',
        },
        solution: { selected: [0] },
        ar: { instruction: 'لماذا **أخطأ** النموذج في مثالك الصعب؟', hints: ['تذكّر: النموذج ينظر إلى الأرقام لا إلى الصور.', 'أي الأمثلة المعلَّمة كانت الأقرب؟'] },
      },
    ],
  })
}

// ---------------------------------------------------------------------------------------------------------------- lesson 3
export function lesson3() {
  const ds = clone(CRICKET)
  const ids = ['play', 'stay']
  const train = ds.splits.train.map((id) => ds.rows.find((r) => r.id === id))
  const tree1 = learnTree(ds.features, train, ids, { maxDepth: 1 })
  const tree3 = learnTree(ds.features, train, ids, { maxDepth: 3 })
  return lesson({
    id: 'aw-03-decision-trees',
    title: 'Decision trees',
    grade: 6,
    story: `A **decision tree** asks questions one by one, like a game of “yes or no”. Each answer leads to the next question until the tree reaches an answer. Here the school asks one thing every break: **will we play cricket today?** Bit has the wind, the rain and the pitch for 36 days. Build a tree that decides!`,
    skills: ['decision trees', 'questions', 'features'],
    learning_objectives: ['Read a decision tree and follow an example down it', 'Build a tree by choosing questions and answers', 'Notice which facts help a tree and which do not', 'Compare your tree with a tree made by a computer'],
    curriculum_tags: ['Topics related to decisions, conditions and flowcharts in middle-school computing', 'Topics related to introductory ideas about machine learning in middle-school computing'],
    ar: {
      title: 'أشجار القرار',
      story: `**شجرة القرار** تطرح أسئلة واحداً بعد الآخر، مثل لعبة «نعم أو لا». كل جواب يقود إلى السؤال التالي حتى تصل الشجرة إلى جواب. في مدرستنا يُطرح كل استراحة سؤال واحد: **هل نلعب الكريكت اليوم؟** لدى بِت الرياح والمطر وأرض الملعب لـ 36 يوماً. ابنِ شجرة تقرّر!`,
    },
    tasks: [
      {
        id: 'read-a-tree', type: 'mcq',
        instruction: 'This tree decides if the class plays cricket. **Follow it** with the facts below the picture.',
        hints: ['Start at the top and answer each question with Yes or No.', 'Follow the arrow that matches your answer.'],
        spec: {
          figure: {
            type: 'flowchart', title: 'Will we play cricket?',
            nodes: [
              { id: 's', type: 'start', text: 'A new day' },
              { id: 'q1', type: 'decision', text: 'Is the pitch wet?' },
              { id: 'q2', type: 'decision', text: 'Is the wind more than 20?' },
              { id: 'e1', type: 'end', text: 'Stay inside' },
              { id: 'e2', type: 'end', text: 'Play cricket' },
            ],
            edges: [
              { from: 's', to: 'q1' },
              { from: 'q1', to: 'q2', label: 'No' }, { from: 'q1', to: 'e1', label: 'Yes' },
              { from: 'q2', to: 'e1', label: 'Yes' }, { from: 'q2', to: 'e2', label: 'No' },
            ],
          },
          question: 'Today the pitch is dry and the wind is 25 km/h. What does the tree say?',
          options: ['Play cricket', 'Stay inside', 'The tree cannot say', 'Ask the pitch'],
          correct: [1],
          explanation: 'The pitch is dry, so the answer to the first question is No. The wind is more than 20, so the answer to the second question is Yes. That leads to “Stay inside”.',
        },
        solution: { selected: [1] },
        ar: { instruction: 'هذه الشجرة تقرّر هل يلعب الصف الكريكت. **اتبعها** بالمعلومات الموجودة تحت الصورة.', hints: ['ابدأ من الأعلى وأجب عن كل سؤال بنعم أو لا.', 'اتبع السهم المطابق لجوابك.'] },
      },
      {
        id: 'first-tree', type: 'ml_tree',
        instruction: 'Build a tree with **just one question**. Choose the question that sorts the days best. Press **Check** to try it on days you have not seen.',
        hints: ['Look at the table: which fact is the same for most “Stay inside” days?', 'Press “Ask a question”, then choose the answer for the Yes and No boxes.'],
        spec: {
          prompt: 'One question only.',
          dataset: ds,
          goals: { minAccuracy: 0.7, maxDepth: 1 },
        },
        solution: { tree: tree1 },
        ar: { instruction: 'ابنِ شجرة بـ **سؤال واحد فقط**. اختر السؤال الذي يفرز الأيام أفضل فرز. اضغط **تحقق** لتجربتها على أيام لم ترها.', hints: ['انظر إلى الجدول: أي معلومة تتكرر في معظم أيام «نبقى في الداخل»؟', 'اضغط «اطرح سؤالاً» ثم اختر الجواب لمربعي نعم ولا.'] },
      },
      {
        id: 'useful-question', type: 'mcq',
        instruction: 'Some facts in the table help the tree. Some do **not**. Which fact did **not** help decide?',
        hints: ['Try a question about each fact and watch the training score.', 'Which fact never changes the decision?'],
        spec: {
          question: 'Which fact does NOT help decide if we play cricket?',
          options: ['The temperature', 'The wind', 'The rain', 'Whether the pitch is wet'],
          correct: [0],
          explanation: 'On these days the temperature made no difference: a hot day and a cold day were decided by the wind, the rain and the pitch. A good tree ignores facts that do not help.',
        },
        solution: { selected: [0] },
        ar: { instruction: 'بعض المعلومات في الجدول تساعد الشجرة وبعضها **لا** يساعد. أي معلومة **لم** تساعد في القرار؟', hints: ['جرّب سؤالاً عن كل معلومة وراقب نتيجة التدريب.', 'أي معلومة لا تغيّر القرار أبداً؟'] },
      },
      {
        id: 'better-tree', type: 'ml_tree',
        instruction: 'Now build a **better tree**. You may ask up to **3 questions in a row**. When you pass, Bit shows you a tree that a computer worked out by itself.',
        hints: ['A day is “Stay inside” if the pitch is wet, or it rains, or the wind is strong.', 'Put one question under another, one for each reason.'],
        spec: {
          prompt: 'Up to 3 questions in a row.',
          dataset: ds,
          goals: { minAccuracy: 0.9, maxDepth: 3 },
          compare: { maxDepth: 3 },
        },
        solution: { tree: tree3 },
        ar: { instruction: 'الآن ابنِ **شجرة أفضل**. يمكنك طرح حتى **3 أسئلة متتالية**. عندما تنجح سيعرض لك بِت شجرة استنتجها الحاسوب وحده.', hints: ['يكون اليوم «نبقى في الداخل» إذا كانت الأرض مبلّلة أو يهطل المطر أو الرياح قوية.', 'ضع سؤالاً تحت سؤال، سؤالاً لكل سبب.'] },
      },
      {
        id: 'too-many-questions', type: 'mcq',
        instruction: 'Could a tree have **too many** questions? Choose the best answer.',
        hints: ['Imagine a question for every single day in the table.', 'Would that tree work on a new day?'],
        spec: {
          question: 'Why is it not good to ask a question for every single day in the table?',
          options: ['The tree learns the old days by heart, but does badly on new days', 'The tree gets too tired', 'Trees may only have three questions', 'It makes the table longer'],
          correct: [0],
          explanation: 'A tree that remembers every old day is like a student who learns the answers by heart. It is perfect on the old days but not on new ones. A short tree that finds the real reasons works better.',
        },
        solution: { selected: [0] },
        ar: { instruction: 'هل يمكن أن يكون في الشجرة أسئلة **أكثر من اللازم**؟ اختر أفضل جواب.', hints: ['تخيّل سؤالاً لكل يوم في الجدول.', 'هل تنجح تلك الشجرة في يوم جديد؟'] },
      },
    ],
  })
}
