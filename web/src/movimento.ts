/**
 * Motion in three moments only: the title decodes once, a profile draws itself (in the hero and
 * when a result arrives), and the KPI bars fill when they come into view. With "reduce motion" on,
 * none of it runs and the page stays as the CSS draws it.
 */
import { gsap } from 'gsap';
import { ScrambleTextPlugin } from 'gsap/ScrambleTextPlugin';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import Lenis from 'lenis';

gsap.registerPlugin(ScrambleTextPlugin, ScrollTrigger);

const calmo = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
let lenis: Lenis | undefined;

/** Draws a profile: the line leaves the target, the box opens, then rows and rulers fill in. */
export function revelar(raiz: ParentNode): void {
  if (calmo()) return;
  const alvo = raiz.querySelector<HTMLElement>('.alvo span');
  const perfil = raiz.querySelector<HTMLElement>('.perfil');
  if (!alvo || !perfil) return;
  const linhas = perfil.querySelectorAll(
    '.fichas > div, .regua, .compras li, .caminho, .perfil > h3, .extrato',
  );
  const trechos = perfil.querySelectorAll('.trecho');
  gsap
    .timeline({ defaults: { ease: 'power3.out' } })
    .fromTo(alvo, { '--desce': 0, '--vai': 0 }, { '--desce': 1, duration: 0.25, ease: 'none' })
    .to(alvo, { '--vai': 1, duration: 0.15, ease: 'none' })
    .from(perfil, { scaleY: 0, transformOrigin: '50% 0', duration: 0.35 })
    .from(linhas, { autoAlpha: 0, x: -10, duration: 0.3, stagger: 0.05 }, '-=0.1')
    .from(trechos, { scaleX: 0, transformOrigin: '0 50%', duration: 0.5, stagger: 0.08 }, '<');
}

function decodificarTitulo(): void {
  const titulo = document.querySelector<HTMLElement>('.hero h1');
  if (!titulo?.textContent) return;
  titulo.setAttribute('aria-label', titulo.textContent); // screen readers get the final text only
  titulo.style.minHeight = `${String(titulo.offsetHeight)}px`; // scrambled lines wrap differently
  gsap.to(titulo, {
    duration: 1.1,
    onComplete: () => titulo.style.removeProperty('min-height'),
    scrambleText: { text: titulo.textContent, chars: '01#/<>_', revealDelay: 0.25, speed: 0.6 },
  });
}

function encherMetricas(): void {
  const metricas = document.querySelector('.metricas');
  if (!metricas) return;
  gsap.from(metricas.querySelectorAll('.trecho'), {
    scaleX: 0,
    transformOrigin: '0 50%',
    duration: 0.8,
    ease: 'power2.out',
    stagger: 0.06,
    scrollTrigger: { trigger: metricas, start: 'top 80%', once: true },
  });
}

/** Smooth scroll for the in-page links; the skip link keeps the native jump, which moves focus. */
function rolarSuave(): void {
  lenis = new Lenis({ autoRaf: false });
  lenis.on('scroll', () => {
    ScrollTrigger.update();
  });
  gsap.ticker.add((t) => lenis?.raf(t * 1000));
  gsap.ticker.lagSmoothing(0);
  document.addEventListener('click', (e) => {
    const link = (e.target as Element).closest<HTMLAnchorElement>('.topo nav a, #ir-console');
    const destino = link && document.querySelector<HTMLElement>(link.hash);
    if (!destino) return;
    e.preventDefault();
    lenis?.scrollTo(destino, {
      offset: -72,
      onComplete: () => {
        const foco = destino.querySelector<HTMLElement>('select, input') ?? destino;
        if (foco === destino) destino.tabIndex = -1;
        foco.focus({ preventScroll: true });
      },
    });
  });
}

export function iniciarMovimento(): void {
  if (calmo()) return;
  rolarSuave();
  decodificarTitulo();
  revelar(document.querySelector('.hero') ?? document);
  encherMetricas();
}
