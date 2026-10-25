// Lesson, task and course text in the active language, for the local demo (the Frappe server does the same in
// codelab/translations_util.py). A lesson, task or course file may carry an optional "ar" object:
//   lesson  { title, story }     task  { instruction, hints }     course  { title, description }
// Anything missing falls back to English; tasks without Arabic text get `translated: false` (shown as "English only").
import i18n from '../i18n/index.js'

const lang = () => (i18n.language === 'ar' ? 'ar' : null)
const present = (v) => v !== undefined && v !== null && v !== '' && !(Array.isArray(v) && v.length === 0)

export function localizedCourse(course) {
  const l = lang()
  const t = l && course.ar
  if (!t) return course
  return { ...course, title: present(t.title) ? t.title : course.title, description: present(t.description) ? t.description : course.description }
}

export function localizedLessonTitle(lesson) {
  const l = lang()
  return l && present(lesson.ar?.title) ? lesson.ar.title : lesson.title
}

export function localizedLesson(lesson) {
  const l = lang()
  if (!l) return lesson
  const t = lesson.ar ?? {}
  return {
    ...lesson,
    title: present(t.title) ? t.title : lesson.title,
    story: present(t.story) ? t.story : lesson.story,
    support_note: present(t.support_note) ? t.support_note : lesson.support_note,
    tasks: lesson.tasks.map((task) => {
      const tt = task.ar ?? {}
      return {
        ...task,
        instruction: present(tt.instruction) ? tt.instruction : task.instruction,
        hints: present(tt.hints) ? tt.hints : task.hints,
        translated: present(tt.instruction),
      }
    }),
  }
}
