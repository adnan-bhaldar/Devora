import { useCallback, useEffect, useMemo, useState } from 'react'
import { flushSync } from 'react-dom'
import { ThemeContext } from './themeContext.js'
import { readStorage, writeStorage } from '../utils/storage.js'

const STORAGE_KEY = 'devora-theme'
const DARK_QUERY = '(prefers-color-scheme: dark)'
const REDUCED_QUERY = '(prefers-reduced-motion: reduce)'
const REVEAL_MS = 650

// Same values as the <meta name="theme-color"> tags in index.html (browser bar colour on phones).
const BAR_COLORS = { light: '#fbfbfd', dark: '#07070b' }

function getInitialTheme() {
    const applied = document.documentElement.dataset.theme
    if (applied === 'light' || applied === 'dark') return applied
    return window.matchMedia(DARK_QUERY).matches ? 'dark' : 'light'
}

export default function ThemeProvider({ children }) {
    const [theme, setTheme] = useState(getInitialTheme)

    useEffect(() => {
        document.documentElement.dataset.theme = theme

        // index.html picks the browser bar colour from the DEVICE theme. When the visitor chose the
        // other one, the bar would clash, so both tags are pointed at the colour of the theme in use.
        document.querySelectorAll('meta[name="theme-color"]').forEach((meta) => {
            meta.setAttribute('content', BAR_COLORS[theme])
        })
    }, [theme])

    // Follow system changes only until the user makes an explicit choice.
    useEffect(() => {
        const mediaQuery = window.matchMedia(DARK_QUERY)
        const handleChange = (event) => {
            const stored = readStorage(STORAGE_KEY)
            if (stored !== 'light' && stored !== 'dark') {
                setTheme(event.matches ? 'dark' : 'light')
            }
        }
        mediaQuery.addEventListener('change', handleChange)
        return () => mediaQuery.removeEventListener('change', handleChange)
    }, [])

    /*
     * Flip the theme. `origin` (optional) is the element that was clicked: the new theme grows out
     * of its centre as a circle. Without one, the header's theme button is used.
     *
     * Smooth path: the View Transitions API. The browser takes a picture of the page, the theme
     * changes underneath, and the new look is revealed over the picture. Everything changes at the
     * same moment (text, gradients, shadows, code blocks), so nothing lags or flickers.
     * Browsers without it, and visitors who prefer reduced motion, just switch instantly.
     */
    const toggleTheme = useCallback((origin) => {
        const root = document.documentElement
        const next = root.dataset.theme === 'dark' ? 'light' : 'dark'
        writeStorage(STORAGE_KEY, next)

        const apply = () => {
            root.dataset.theme = next // the CSS changes right now
            flushSync(() => setTheme(next)) // React (icons, labels) catches up in the same frame
        }

        const canAnimate =
            typeof document.startViewTransition === 'function' &&
            !window.matchMedia(REDUCED_QUERY).matches
        if (!canAnimate) {
            apply()
            return
        }

        const button = origin?.getBoundingClientRect ? origin : document.querySelector('[data-theme-toggle]')
        const rect = button?.getBoundingClientRect()
        const x = rect ? rect.left + rect.width / 2 : window.innerWidth / 2
        const y = rect ? rect.top + rect.height / 2 : 0
        // far enough to reach the farthest corner, so the circle always covers the whole page
        const radius = Math.hypot(Math.max(x, window.innerWidth - x), Math.max(y, window.innerHeight - y))

        // Colour transitions are switched off while the picture is taken. Otherwise buttons and
        // cards would start fading from the old colours and show up half-changed in the new look.
        root.classList.add('theme-changing')
        const transition = document.startViewTransition(apply)
        transition.finished.finally(() => root.classList.remove('theme-changing'))
        transition.ready
            .then(() => {
                root.animate(
                    { clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${radius}px at ${x}px ${y}px)`] },
                    {
                        duration: REVEAL_MS,
                        easing: 'cubic-bezier(0.65, 0, 0.35, 1)',
                        pseudoElement: '::view-transition-new(root)',
                    },
                )
            })
            .catch(() => {}) // the transition was skipped (for example a second click): nothing to animate
    }, [])

    const value = useMemo(() => ({ theme, toggleTheme }), [theme, toggleTheme])

    return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>
}