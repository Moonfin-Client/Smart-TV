// The Details Screen Styles that draw in a component of their own, by their setting value (v1
// Classic, v3 Spotlight, v4 Nouveau, v5 Minimalist, v6 Stage, v7 Premiere, v8 Quick Look, v9 Frost,
// v10 Marquee), the theme's own layout trees (layout for details, personLayout for people), and
// DetailModals. Modern (v2) draws in Details.jsx itself, and a value with no entry here falls back
// to it.
// A style gets `page` (the page's handle), `tokens`, `quickLook` and `held`, and hands back
// { paint(bag), setFocus(), skeletonBoxes() } through `ref`. paint() runs on every load step, and
// the style draws its own backdrop from bag.backdropUrl. While `held` (only the card is drawn),
// everything but the backdrop stays hidden.
import Spotlight from './spotlight/Spotlight.jsx'
import Frost from './frost/Frost.jsx'
import Nouveau from './nouveau/Nouveau.jsx'
import Classic from './classic/Classic.jsx'
import Minimalist from './minimalist/Minimalist.jsx'
import Premiere from './premiere/Premiere.jsx'
import QuickLook from './quickLook/QuickLook.jsx'
import Stage from './stage/Stage.jsx'
import Marquee from './marquee/Marquee.jsx'
import Kids from './kids/Kids.jsx'
import Layout, { PersonLayout } from './layout/Layout.jsx'
import DetailModals from '../../ui/components/modals/DetailModals.jsx'

export const STYLES = {
  v1: Classic,
  v3: Spotlight,
  v4: Nouveau,
  v5: Minimalist,
  v6: Stage,
  v7: Premiere,
  v8: QuickLook,
  v9: Frost,
  v10: Marquee,
  // Kids Mode's own page for a show or movie, which no setting picks.
  kids: Kids,
  layout: Layout,
  personLayout: PersonLayout,
}
export const MODALS = DetailModals
