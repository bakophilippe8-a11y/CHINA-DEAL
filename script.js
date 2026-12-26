(() => {
  'use strict';

  const api = window.CHINADEAL;
  if (api) {
    api.updateCartBadge();
    api.syncAuthLink();
  }

  // Global search form redirects to recherche.html?q=...
  const searchForm = document.getElementById('searchForm');
  const searchInput = document.getElementById('searchInput');
  if (searchForm && searchInput) {
    searchForm.addEventListener('submit', (e) => {
      e.preventDefault();
      const query = searchInput.value.trim();
      window.location.href = query
        ? `recherche.html?q=${encodeURIComponent(query)}`
        : 'offres.html';
    });
  }

  // Global delegate for "Ajouter au panier" buttons on catalog/product pages
  document.addEventListener('click', (e) => {
    const addBtn = e.target.closest('[data-add-id]');
    if (addBtn && api) {
      e.preventDefault();
      const qty = Number(addBtn.dataset.qty || 1);
      api.addToCart(Number(addBtn.dataset.addId), qty);
    }
  });

  // Homepage Carousel (only runs if slider exists)
  const heroSlider = document.getElementById('heroSlider');
  if (heroSlider) {
    const slides = Array.from(heroSlider.querySelectorAll('.hero-slide'));
    const dots = Array.from(document.querySelectorAll('#sliderDots .dot'));
    const sliderPrev = document.getElementById('sliderPrev');
    const sliderNext = document.getElementById('sliderNext');
    let currentSlide = 0;
    let sliderTimer = null;

    function goToSlide(index) {
      currentSlide = (index + slides.length) % slides.length;
      slides.forEach((slide, i) => slide.classList.toggle('active', i === currentSlide));
      dots.forEach((dot, i) => dot.classList.toggle('active', i === currentSlide));
    }

    function startAutoSlide() {
      stopAutoSlide();
      sliderTimer = setInterval(() => goToSlide(currentSlide + 1), 6000);
    }

    function stopAutoSlide() {
      if (sliderTimer) clearInterval(sliderTimer);
    }

    if (sliderPrev) {
      sliderPrev.addEventListener('click', () => {
        goToSlide(currentSlide - 1);
        startAutoSlide();
      });
    }

    if (sliderNext) {
      sliderNext.addEventListener('click', () => {
        goToSlide(currentSlide + 1);
        startAutoSlide();
      });
    }

    dots.forEach((dot) => {
      dot.addEventListener('click', () => {
        goToSlide(Number(dot.dataset.slide));
        startAutoSlide();
      });
    });

    heroSlider.addEventListener('mouseenter', stopAutoSlide);
    heroSlider.addEventListener('mouseleave', startAutoSlide);
    startAutoSlide();
  }
})();
