// The local demo has no classes (and so no leaderboards to manage).
const unavailable = async () => {
  throw new Error('Class leaderboards need a Code Lab server. They are not part of the local demo.')
}
export const listChallenges = unavailable
export const getChallengeBoard = unavailable
export const setChallengeBoard = unavailable
