import type { PresetContext } from '../base'
import type { FeatureModule } from '../index'

export default function sanitizeSvg({ mediaReplace }: PresetContext): FeatureModule {
  return {
    modules: ['@michaelthielemann/kestrel-sanitize-svg'],
    pipelines: {},
    patches: [
      { pipeline: 'uploadMedia', steps: ['sanitize.svg'], at: 'before', anchor: 'media.upload' },
      ...(mediaReplace === true
        ? [{ pipeline: 'replaceMedia', steps: ['sanitize.svg'], at: 'before', anchor: 'media.replace' } as const]
        : []),
    ],
  }
}
