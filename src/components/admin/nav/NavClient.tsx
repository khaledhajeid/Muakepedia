'use client'
/* eslint-disable @next/next/no-img-element -- Payload graphics render outside next/image's optimisation path */

import { Hamburger, Link, useNav, useWindowInfo } from '@payloadcms/ui'
import { usePathname } from 'next/navigation'
import { useEffect, useState } from 'react'

import { ar } from '@/i18n/ar'

import { isAt, type NavArea } from './areas'
import { NavIcon } from './NavIcon'
import { useWaiting } from './useWaiting'

const t = ar.admin.nav

export function NavClient({ areas, home }: { areas: NavArea[]; home: string }) {
  const pathname = usePathname()
  const waiting = useWaiting()
  const { hydrated, navOpen, navRef, setNavOpen, shouldAnimate } = useNav()

  // Payload shuts the menu on every screen up to 1440px, which is most laptops. Here it stays
  // as the person left it (open at first) wherever it fits beside the page. After Payload's own
  // effect for the same change of width, hence the timer.
  const {
    breakpoints: { l: laptop, m: tablet },
  } = useWindowInfo()
  const [preferred] = useState(navOpen)
  useEffect(() => {
    if (!hydrated || !preferred || !laptop || tablet) return
    const timer = setTimeout(() => setNavOpen(true))
    return () => clearTimeout(timer)
  }, [hydrated, laptop, preferred, setNavOpen, tablet])

  const current = areas.find((area) => area.items.some((item) => isAt(pathname, item.href)))
  // The last areas run the encyclopedia rather than fill it: named apart.
  const management = areas.find((area) => area.id === 'site' || area.id === 'accounts')?.id
  const className = [
    'nav mk-nav',
    navOpen && 'nav--nav-open',
    shouldAnimate && 'nav--nav-animate',
    hydrated && 'nav--nav-hydrated',
  ]
    .filter(Boolean)
    .join(' ')

  return (
    <aside className={className} inert={!navOpen ? true : undefined}>
      <div className="nav__scroll" ref={navRef as React.RefObject<HTMLDivElement>}>
        <nav className="mk-nav__wrap" aria-label={t.label}>
          <Link className="mk-nav__brand" href={home} prefetch={false}>
            <img src="/brand/mark-light.png" alt="" width={40} height={40} />
            <span>{ar.admin.menuName}</span>
          </Link>
          <ul className="mk-nav__areas">
            <li>
              <Link
                className="mk-nav__area"
                href={home}
                prefetch={false}
                aria-current={pathname === home ? 'page' : undefined}
              >
                <NavIcon name="home" />
                <span>{t.home}</span>
              </Link>
            </li>
            {areas.map((area) => {
              const open = area === current
              const badge = area.id === 'review' ? waiting : null
              return (
                <li key={area.id}>
                  {area.id === management ? <p className="mk-nav__group">{t.management}</p> : null}
                  <Link
                    className={badge ? 'mk-nav__area mk-revision-badge' : 'mk-nav__area'}
                    href={badge?.href ?? area.items[0].href}
                    prefetch={false}
                    aria-current={open ? 'true' : undefined}
                  >
                    <NavIcon name={area.id} />
                    <span>{area.label}</span>
                    {badge ? (
                      <span className="mk-nav__count">
                        {badge.count}
                        <span className="mk-sr-only"> {badge.label}</span>
                      </span>
                    ) : null}
                  </Link>
                  {area.items.length > 1 ? (
                    <ul className="mk-nav__items" hidden={!open}>
                      {area.items.map((item) => (
                        <li key={item.slug}>
                          <Link
                            href={item.href}
                            prefetch={false}
                            aria-current={isAt(pathname, item.href) ? 'page' : undefined}
                          >
                            {item.label}
                          </Link>
                        </li>
                      ))}
                    </ul>
                  ) : null}
                </li>
              )
            })}
          </ul>
          <Link className="mk-nav__area mk-nav__leave" href={`${home}/logout`} prefetch={false}>
            <NavIcon name="leave" />
            <span>{t.leave}</span>
          </Link>
        </nav>
      </div>
      {/* On a phone the menu covers the page; this closes it. */}
      <div className="nav__header">
        <div className="nav__header-content">
          <button
            type="button"
            className="nav__mobile-close"
            aria-label={t.close}
            tabIndex={navOpen ? undefined : -1}
            onClick={() => setNavOpen(false)}
          >
            <Hamburger isActive />
          </button>
        </div>
      </div>
    </aside>
  )
}
