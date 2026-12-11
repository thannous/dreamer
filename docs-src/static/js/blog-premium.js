(() => {
  const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const carousel = document.querySelector('[data-blog-carousel]');
  const prevButton = document.querySelector('[data-carousel-prev]');
  const nextButton = document.querySelector('[data-carousel-next]');
  const articlesGrid = document.querySelector('#articlesGrid');
  const nonArticleGridItems = Array.from(document.querySelectorAll('#articlesGrid > :not(.article-card)'));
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
      option.setAttribute('aria-selected', String(isActive));
    });
  };

  const sortArticles = () => {
    if (!articlesGrid) return;
    const direction = activeSort === 'reading-time-asc' ? 1 : -1;
    const sorted = activeSort === 'recent'
      ? articles
      : [...articles].sort((a, b) => direction * (a.minutes - b.minutes));
    articlesGrid.append(...sorted.map(({ card }) => card), ...nonArticleGridItems);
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

    nonArticleGridItems.forEach((item) => setHidden(item, controlsActive));
    if (resultsCount && resultsNumber) {
      resultsNumber.textContent = String(visibleCount);
      resultsCount.classList.toggle('hidden', !controlsActive);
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

  sortButton?.addEventListener('click', () => {
    const isHidden = sortMenu?.classList.contains('hidden');
    sortMenu?.classList.toggle('hidden', !isHidden);
    sortButton.setAttribute('aria-expanded', String(isHidden));
  });

  sortOptions.forEach((option) => {
    option.setAttribute('type', 'button');
    option.addEventListener('click', () => {
      const sort = option.dataset.sort || 'recent';
      if (sortLabel) {
        sortLabel.textContent = option.textContent.trim();
      }
      sortMenu?.classList.add('hidden');
      sortButton?.setAttribute('aria-expanded', 'false');
      if (activeSort === sort) return;
      activeSort = sort;
      setSortOptionState();
      sortArticles();
    });
  });

  document.addEventListener('click', (event) => {
    if (!sortMenu || !sortButton || sortMenu.classList.contains('hidden')) return;
    if (!sortMenu.contains(event.target) && !sortButton.contains(event.target)) {
      sortMenu.classList.add('hidden');
      sortButton.setAttribute('aria-expanded', 'false');
    }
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
