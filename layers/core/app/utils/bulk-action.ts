/** The action a job on many entries carries for a transition of the workflow, and the last segment of the route that starts it. No other action of a collection starts like that, so a transition may have any name. */
export const transitionBulkAction = (transition: string): string => `transition-${transition}`;
