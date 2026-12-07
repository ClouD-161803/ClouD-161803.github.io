export interface NavItem {
  label: string;
  href: string;
}

export const nav: NavItem[] = [
  { label: 'about', href: '/' },
  { label: 'research', href: '/research/' },
  { label: 'projects', href: '/projects/' },
  { label: 'essays', href: '/essays/' },
  { label: 'talks', href: '/talks/' },
  { label: 'photography', href: '/photography/' },
  { label: 'art', href: '/art/' },
  { label: 'music', href: '/music/' },
  { label: 'tycho', href: '/tycho/' },
];
