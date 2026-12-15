(() => {
  const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const carousel = document.querySelector('[data-blog-carousel]');
  const prevButton = document.querySelector('[data-carousel-prev]');
  const nextButton = document.querySelector('[data-carousel-next]');
  const articlesGrid = document.querySelector('#articlesGrid');
  const featured = document.querySelector('.blog-premium-carousel');
  const latest = document.querySelector('.blog-premium-latest-heading');
  const emptySearch = document.querySelector('#emptySearch');
  const searchInput = document.querySelector('#blogSearch');
  const filterButtons = Array.from(document.querySelectorAll('#categoryFilters .filter-chip'));
  const sortButton = document.querySelector('#sortButton');
  const sortMenu = document.querySelector('#sortMenu');
  const sortOptions = Array.from(document.querySelectorAll('#sortMenu .sort-option'));
  const sortLabel = document.querySelector('#sortLabel');
  const resultsCount = document.querySelector('#resultsCount');
  const resultsNumber = document.querySelector('#resultsNumber');
  let activeCategory = 'all';
  let activeSort = 'recent';

  const normalizeText = (value) =>
    String(value || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .trim();

  const categoryGroup = (category) => {
    const normalized = normalizeText(category);
    if (['reve-lucide', 'lucid-dreams', 'suenos-lucidos'].includes(normalized)) return 'lucid';
    if (['guide', 'guia'].includes(normalized)) return 'guide';
    if (['science', 'ciencia'].includes(normalized)) return 'science';
    if (['interpretation', 'interpretacion'].includes(normalized)) return 'interpretation';
    if (['reference', 'referencia'].includes(normalized)) return 'reference';
    return normalized;
  };

  // Keep the editorial order intact. Index the article copy only on first search.
  const articles = Array.from(document.querySelectorAll('#articlesGrid .article-card'), (card) => ({
    card,
    category: categoryGroup(card.dataset.category),
    minutes: Number(card.dataset.readingTime || 0),
    searchText: null,
  }));

  if (carousel && prevButton && nextButton) {
    const scrollCards = (direction) => carousel.scrollBy({
      left: direction * Math.max(280, Math.round(carousel.clientWidth * 0.72)),
      behavior: prefersReducedMotion.matches ? 'instant' : 'smooth',
    });
    prevButton.addEventListener('click', () => scrollCards(-1));
    nextButton.addEventListener('click', () => scrollCards(1));

    // Follow both touch swipes and the arrow buttons without a scroll handler.
    const counter = document.querySelector('.blog-carousel-count');
    if (counter && 'IntersectionObserver' in window) {
      const cards = Array.from(carousel.querySelectorAll('.blog-carousel-card'));
      const visible = new Set();
      const slides = new IntersectionObserver((entries) => {
        for (const { target, intersectionRatio } of entries) {
          if (intersectionRatio >= 0.5) visible.add(target);
          else visible.delete(target);
        }
        const range = cards.filter((card) => visible.has(card));
        if (!range.length) return;
        const first = cards.indexOf(range[0]) + 1;
        const last = cards.indexOf(range[range.length - 1]) + 1;
        counter.textContent = `${first === last ? first : first + '–' + last} / ${cards.length}`;
      }, { root: carousel, threshold: 0.5 });
      cards.forEach((card) => slides.observe(card));
    }
  }

  const setFilterButtonState = () => {
    filterButtons.forEach((button) => {
      const isActive = button.dataset.category === activeCategory;
      button.classList.toggle('active', isActive);
      button.setAttribute('aria-pressed', String(isActive));
    });
  };

  const setSortOptionState = () => {
    sortOptions.forEach((option) => {
      const isActive = option.dataset.sort === activeSort;
      option.classList.toggle('active', isActive);
      option.setAttribute('aria-pressed', String(isActive));
    });
  };

  const sortArticles = () => {
    if (!articlesGrid) return;
    const direction = activeSort === 'reading-time-asc' ? 1 : -1;
    const sorted = activeSort === 'recent'
      ? articles
      : [...articles].sort((a, b) => direction * (a.minutes - b.minutes));
    articlesGrid.append(...sorted.map(({ card }) => card));
  };

  const setHidden = (item, hidden) => {
    if (item.classList.contains('is-hidden') === hidden) return;
    item.classList.toggle('is-hidden', hidden);
    item.setAttribute('aria-hidden', String(hidden));
  };

  const applyArticleControls = () => {
    const query = normalizeText(searchInput?.value);
    const category = categoryGroup(activeCategory);
    const controlsActive = category !== 'all' || Boolean(query);
    let visibleCount = 0;

    articles.forEach((article) => {
      const { card } = article;
      let visible = category === 'all' || article.category === category;
      if (visible && query) {
        article.searchText ??= normalizeText(
          `${card.dataset.title || ''} ${card.dataset.category || ''} ${card.textContent || ''}`
        );
        visible = article.searchText.includes(query);
      }
      setHidden(card, !visible);
      if (visible) visibleCount += 1;
    });

    // Keep filters stationary when browsing by category. Only a text search
    // starts in the header, above the editorial selection.
    if (featured) featured.hidden = Boolean(query);
    if (latest) latest.hidden = Boolean(query);
    if (emptySearch) emptySearch.hidden = visibleCount > 0;
    if (resultsCount && resultsNumber) {
      resultsNumber.textContent = String(visibleCount);
      resultsCount.tabIndex = -1;
      resultsCount.hidden = !controlsActive;
    }
  };

  filterButtons.forEach((button) => {
    button.setAttribute('type', 'button');
    button.addEventListener('click', () => {
      activeCategory = button.dataset.category || 'all';
      setFilterButtonState();
      applyArticleControls();
    });
  });

  searchInput?.addEventListener('input', applyArticleControls);
  searchInput?.addEventListener('keydown', (event) => {
    if (event.isComposing || !searchInput.value) return;
    if (event.key === 'Enter' && resultsCount && !resultsCount.hidden) {
      // Dismiss the mobile keyboard and place the count above the first match.
      event.preventDefault();
      resultsCount.focus({ preventScroll: true });
      resultsCount.scrollIntoView({ block: 'start', behavior: prefersReducedMotion.matches ? 'instant' : 'smooth' });
      return;
    }
    if (event.key !== 'Escape') return;
    event.preventDefault();
    searchInput.value = '';
    applyArticleControls();
  });

  const setSortOpen = (open) => {
    sortMenu?.classList.toggle('hidden', !open);
    sortButton?.setAttribute('aria-expanded', String(open));
  };
  sortButton?.setAttribute('aria-controls', 'sortMenu');
  setSortOpen(false);
  sortButton?.addEventListener('click', () => setSortOpen(sortMenu.classList.contains('hidden')));
  const dropdown = document.querySelector('#sortDropdown');
  dropdown?.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || sortMenu.classList.contains('hidden')) return;
    setSortOpen(false);
    sortButton.focus();
  });
  dropdown?.addEventListener('focusout', (event) => {
    if (event.relatedTarget && !dropdown.contains(event.relatedTarget)) setSortOpen(false);
  });

  sortOptions.forEach((option) => {
    option.setAttribute('type', 'button');
    option.addEventListener('click', () => {
      const sort = option.dataset.sort || 'recent';
      if (sortLabel) {
        sortLabel.textContent = option.textContent.trim();
      }
      setSortOpen(false);
      sortButton?.focus({ preventScroll: true });
      if (activeSort === sort) return;
      activeSort = sort;
      setSortOptionState();
      sortArticles();
    });
  });

  document.addEventListener('click', (event) => {
    if (!sortMenu || !sortButton || sortMenu.classList.contains('hidden')) return;
    if (!dropdown?.contains(event.target)) setSortOpen(false);
  });

  setFilterButtonState();
  setSortOptionState();
  applyArticleControls();

  // First-screen cards stay still. Only animate a card once it enters from outside.
  if (prefersReducedMotion.matches || !('IntersectionObserver' in window)) return;
  const offscreen = new WeakSet();
  const observer = new IntersectionObserver((entries) => {
    for (const { target, isIntersecting } of entries) {
      if (!isIntersecting) {
        offscreen.add(target);
        continue;
      }
      observer.unobserve(target);
      if (offscreen.has(target) && !prefersReducedMotion.matches) {
        target.classList.add('blog-card-enter');
      }
    }
  });
  document.querySelectorAll('.blog-carousel-card, .blog-premium .article-card, .blog-premium-hub-grid a')
    .forEach((card) => observer.observe(card));

  const clearEntrance = (event) => {
    if (event.animationName === 'blog-card-enter') event.target.classList.remove('blog-card-enter');
  };
  document.addEventListener('animationend', clearEntrance);
  document.addEventListener('animationcancel', clearEntrance);
})();
