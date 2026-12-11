/** Category visuals: icon + tint class (see .tint-* in scss/pages/store.scss). */
export const CATEGORY_ICONS = {
  Electronics: 'headphones',
  Fashion: 'bag',
  'Home & Kitchen': 'cup-hot',
  Beauty: 'droplet-half',
  Sports: 'bicycle',
  Books: 'book',
}

export const categoryClass = (category = 'other') =>
  `tint-${category.toLowerCase().replace(/&/g, '').trim().replace(/\s+/g, '-')}`

export const categoryIcon = (category) => CATEGORY_ICONS[category] ?? 'box'

export const categoryThumb = (category, className = 'thumb') =>
  `<span class="${className} ${categoryClass(category)}" aria-hidden="true"><i class="bi bi-${categoryIcon(category)}"></i></span>`
