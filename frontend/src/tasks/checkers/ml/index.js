// The machine-learning engine of the shared checker package: small, in-house, deterministic models for teaching.
// Used by the browser, `npm run verify-lessons` and the marker, so a result is the same everywhere.
// It is for SMALL EDUCATIONAL datasets (a few hundred rows at most). It is not production machine learning.
//
//   rng.js       seeded random numbers            dataset.js   the dataset format, validation, public (student) view
//   knn.js       k-nearest-neighbours             tree.js      a tree evaluator for student trees, and a Gini tree learner
//   text.js      keyword rules and TF-IDF intents metrics.js   accuracy, per class, confusion matrix, wrong items, train/test split
//   limits.js    the bounds every function enforces
export { LIMITS, MlError } from './limits.js'
export { makeRng } from './rng.js'
export { COLOURS, HIDDEN_SPLIT, SHAPES, assertDataset, featureOf, labelIds, publicDataset, rowById, rowsOf, validateDataset, vectorOf } from './dataset.js'
export { DISTANCES, SCALES, fitKnn, predictAllKnn, predictKnn } from './knn.js'
export { OPS, answersYes, countNodes, depthOf, learnTree, measureTree, predictTree, validateTree } from './tree.js'
export { fitIntents, matchRules, predictIntent, tokenize } from './text.js'
export { accuracy, confusionMatrix, evaluate, misclassified, perClassAccuracy, splitIds } from './metrics.js'
