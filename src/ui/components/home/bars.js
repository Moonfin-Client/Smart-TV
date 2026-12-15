import FeaturedBar from './FeaturedBar.jsx'
import MakdBar from './MakdBar.jsx'
import AyaBar from './AyaBar.jsx'
import GalleryBar from './GalleryBar.jsx'
import BannerBar from './BannerBar.jsx'
import BookshelfBar from './BookshelfBar.jsx'
import TreeBar from './TreeBar.jsx'

// The bar for each featuredBarStyle, for Home to mount with <Dynamic>. A bar gets `items`, `rowPeek`,
// `alpha` and `ref`, and calls Home's onBarSlide, onBarInfo, onBarPlay and onBarTrailer. A bar that
// plays trailers puts its trailer host on the ref'd node as `trailer`. 'off' has no bar, and anything
// unknown gets the default Moonfin bar. The active theme's own layout, which Home also hands its `tree`,
// draws on TreeBar, or on the bar its look names when that bar draws trees itself.
const BARS = { moonfin: FeaturedBar, makd: MakdBar, aya: AyaBar, gallery: GalleryBar, banner: BannerBar, bookshelf: BookshelfBar }
const TREE_BARS = { makd: MakdBar, aya: AyaBar, banner: BannerBar }

export const barComponent = (style, tree) => {
  if (style === 'off') return null
  if (tree) return TREE_BARS[tree.look] || TreeBar
  return BARS[style] || FeaturedBar
}
