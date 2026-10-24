// Teachers: the class heatmap. `@backend` is chosen at build time (see lessonAdapter.js).
//   getClassHeatmap(className, { course, stuckAttempts, stuckTimeMultiple }) -> Promise<Heatmap>   one aggregated call
//   getHeatmapCell(className, student, lesson, taskId) -> Promise<CellDetail>
export * from '@backend/heatmap.js'
