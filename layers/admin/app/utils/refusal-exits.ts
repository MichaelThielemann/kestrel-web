/** Collects what has to give way before a refused save can be shown on the form, such as a field held in full screen. */
export function refusalExits() {
  const exits = new Set<() => Promise<void>>()
  return {
    onRefusedSave(leave: () => Promise<void>): () => void {
      exits.add(leave)
      return () => {
        exits.delete(leave)
      }
    },
    leaveForRefusal: () => Promise.all([...exits].map((leave) => leave())),
  }
}
