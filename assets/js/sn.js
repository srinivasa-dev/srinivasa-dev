document.addEventListener('DOMContentLoaded', () => {
    // Mobile Menu Toggle
    const menuToggleBtn = document.querySelector('.hamburger');
    const navLinks = document.querySelector('.nav-links');

    if (menuToggleBtn && navLinks) {
        menuToggleBtn.addEventListener('click', () => {
            const isOpen = navLinks.classList.toggle('active');
            menuToggleBtn.setAttribute('aria-expanded', String(isOpen));

            const icon = menuToggleBtn.querySelector('i');
            if (icon) {
                icon.classList.toggle('fa-bars', !isOpen);
                icon.classList.toggle('fa-xmark', isOpen);
            }
        });

        // Close menu on link or action button click
        navLinks.querySelectorAll('a, button').forEach(link => {
            link.addEventListener('click', () => {
                navLinks.classList.remove('active');
                menuToggleBtn.setAttribute('aria-expanded', 'false');

                const icon = menuToggleBtn.querySelector('i');
                if (icon) {
                    icon.classList.add('fa-bars');
                    icon.classList.remove('fa-xmark');
                }
            });
        });
    }

    // Hide navbar on scroll down
    let lastScrollY = window.scrollY;
    const navbar = document.querySelector('.navbar');
    const brandName = document.querySelector('[data-brand-name]');
    const brandNameText = brandName?.querySelector('.logo-text') || brandName;
    const scrollTopButton = document.querySelector('.scroll-top');
    const brandSwitchThreshold = 180;
    let activeBrandName = '';
    const setInitialBrandName = () => {
        if (!brandNameText) {
            return;
        }

        activeBrandName = window.scrollY < brandSwitchThreshold ? 'Sn.' : 'Srinivasa.';
        brandNameText.textContent = activeBrandName;
    };

    const updateBrandName = () => {
        if (!brandNameText) {
            return;
        }

        const nextBrandName = window.scrollY < brandSwitchThreshold ? 'Sn.' : 'Srinivasa.';

        if (nextBrandName === activeBrandName) {
            return;
        }

        activeBrandName = nextBrandName;
        brandNameText.classList.add('is-switching');

        window.setTimeout(() => {
            brandNameText.textContent = nextBrandName;
            brandNameText.classList.remove('is-switching');
        }, 110);
    };

    const updateScrollTopTheme = () => {
        if (!scrollTopButton || scrollTopButton.hidden) {
            return;
        }

        const rect = scrollTopButton.getBoundingClientRect();
        const x = Math.max(0, Math.min(window.innerWidth - 1, Math.round(rect.left + rect.width / 2)));
        const y = Math.max(0, Math.min(window.innerHeight - 1, Math.round(rect.top + rect.height / 2)));

        scrollTopButton.style.visibility = 'hidden';
        const underlyingElement = document.elementFromPoint(x, y);
        scrollTopButton.style.visibility = '';

        let node = underlyingElement;
        let backgroundColor = 'rgb(255, 255, 255)';

        while (node && node !== document.body) {
            const computed = window.getComputedStyle(node);
            const color = computed.backgroundColor;

            if (color && color !== 'rgba(0, 0, 0, 0)' && color !== 'transparent') {
                backgroundColor = color;
                break;
            }

            node = node.parentElement;
        }

        const match = backgroundColor.match(/\d+(\.\d+)?/g);
        const [r, g, b] = match ? match.slice(0, 3).map(Number) : [255, 255, 255];
        const luminance = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
        const useLightButton = luminance < 0.45;

        scrollTopButton.classList.toggle('is-light', useLightButton);
        scrollTopButton.classList.toggle('is-dark', !useLightButton);
    };

    window.addEventListener('scroll', () => {
        const isMobileMenuOpen = navLinks?.classList.contains('active');
        if (navbar && !isMobileMenuOpen && window.scrollY > lastScrollY && window.scrollY > 100) {
            navbar.classList.add('nav-hidden');
        } else if (navbar) {
            navbar.classList.remove('nav-hidden');
        }

        updateBrandName();

        if (scrollTopButton) {
            scrollTopButton.hidden = window.scrollY < 300;
            updateScrollTopTheme();
        }

        lastScrollY = window.scrollY;
    });

    if (scrollTopButton) {
        scrollTopButton.classList.add('is-light');
        scrollTopButton.hidden = window.scrollY < 300;
        scrollTopButton.addEventListener('click', () => {
            window.scrollTo({ top: 0, behavior: 'smooth' });
        });
        window.addEventListener('resize', updateScrollTopTheme);
        updateScrollTopTheme();
    }

    setInitialBrandName();

    // Contact form
    const contactForm = document.querySelector('#contact-form');
    const contactStatus = document.querySelector('#contact-status');

    if (contactForm && contactStatus) {
        const formStartedAtField = contactForm.querySelector('input[name="form_started_at"]');
        const minimumFillTimeMs = 4000;
        const submitButton = contactForm.querySelector('button[type="submit"]');
        const nameField = contactForm.querySelector('input[name="name"]');
        const emailField = contactForm.querySelector('input[name="email"]');
        const messageField = contactForm.querySelector('textarea[name="message"]');
        const requiredFields = [nameField, emailField, messageField].filter(Boolean);

        const setStatus = (message, type) => {
            contactStatus.textContent = message;
            contactStatus.classList.remove('is-loading', 'is-success', 'is-error');
            contactStatus.hidden = !message;

            if (message && type) {
                contactStatus.classList.add(`is-${type}`);
            }
        };

        const clearFieldErrors = () => {
            requiredFields.forEach(field => field.classList.remove('is-error'));
        };

        const markMissingFields = () => {
            if (!nameField?.value.trim()) nameField?.classList.add('is-error');
            if (!emailField?.value.trim()) emailField?.classList.add('is-error');
            if (!messageField?.value.trim()) messageField?.classList.add('is-error');
        };

        const setLoadingState = isLoading => {
            contactForm.classList.toggle('is-loading', isLoading);

            if (submitButton) {
                submitButton.disabled = isLoading;
                submitButton.textContent = isLoading ? 'Sending...' : 'Get In Touch';
            }
        };

        requiredFields.forEach(field => {
            field.addEventListener('input', () => {
                if (field.value.trim()) {
                    field.classList.remove('is-error');
                }
            });
        });

        setStatus('');

        if (formStartedAtField) {
            formStartedAtField.value = String(Date.now());
        }

        contactForm.addEventListener('submit', async event => {
            event.preventDefault();

            const formData = new FormData(contactForm);
            const startedAtRaw = formData.get('form_started_at')?.toString().trim();
            const startedAt = Number(startedAtRaw || '0');
            const payload = {
                name: formData.get('name')?.toString().trim(),
                email: formData.get('email')?.toString().trim(),
                message: formData.get('message')?.toString().trim(),
                company: formData.get('company')?.toString().trim(),
                website: formData.get('website')?.toString().trim(),
                formStartedAt: startedAtRaw
            };
            clearFieldErrors();

            if (!payload.name || !payload.email || !payload.message) {
                markMissingFields();
                setStatus('Fill required fields.', 'error');
                return;
            }

            if (!startedAt || Date.now() - startedAt < minimumFillTimeMs) {
                setStatus('Try again in a moment.', 'error');
                return;
            }

            setStatus('Sending...', 'loading');
            setLoadingState(true);

            try {
                const response = await fetch('/api/contact', {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json'
                    },
                    body: JSON.stringify(payload)
                });

                if (!response.ok) {
                    const errorText = await response.text();
                    throw new Error(errorText || 'Failed to send');
                }

                contactForm.reset();
                if (formStartedAtField) {
                    formStartedAtField.value = String(Date.now());
                }
                clearFieldErrors();
                setStatus('Sent.', 'success');
            } catch (error) {
                setStatus(error.message || 'Send failed.', 'error');
            } finally {
                setLoadingState(false);
            }
        });
    }

    // Legacy data-project-url support (if any)
    const projectCards = Array.from(document.querySelectorAll('.project-row[data-project-url]'));

    projectCards.forEach(card => {
        const projectUrl = card.dataset.projectUrl;

        if (!projectUrl) {
            return;
        }

        card.addEventListener('click', event => {
            if (event.target.closest('a')) {
                return;
            }

            window.open(projectUrl, '_blank', 'noopener,noreferrer');
        });

        card.addEventListener('keydown', event => {
            if (event.key === 'Enter' || event.key === ' ') {
                event.preventDefault();
                window.open(projectUrl, '_blank', 'noopener,noreferrer');
            }
        });
    });

    // Projects page category filter
    const filterButtons = Array.from(document.querySelectorAll('.filter-pill[data-filter]'));
    const catalogGrid = document.querySelector('[data-projects-catalog]');
    const projectsCountEl = document.querySelector('[data-projects-count]');

    if (filterButtons.length && catalogGrid) {
        const catalogCards = Array.from(catalogGrid.querySelectorAll('.project-row[data-category]'));
        const totalCount = catalogCards.length;
        const validCategories = new Set(filterButtons.map(btn => btn.dataset.filter));

        const applyFilter = (category, { updateUrl = true } = {}) => {
            const activeCategory = validCategories.has(category) ? category : 'all';
            let visibleCount = 0;

            catalogCards.forEach(card => {
                const matches = activeCategory === 'all' || card.dataset.category === activeCategory;
                card.hidden = !matches;
                if (matches) {
                    visibleCount += 1;
                }
            });

            filterButtons.forEach(button => {
                const isSelected = button.dataset.filter === activeCategory;
                button.setAttribute('aria-pressed', String(isSelected));
            });

            if (projectsCountEl) {
                const activeBtn = filterButtons.find(btn => btn.dataset.filter === activeCategory);
                const label = activeBtn?.dataset.filterLabel || 'projects';
                projectsCountEl.textContent = activeCategory === 'all'
                    ? `Showing all ${totalCount} projects`
                    : `Showing ${visibleCount} of ${totalCount} · ${label}`;
            }

            if (updateUrl) {
                const url = new URL(window.location.href);
                if (activeCategory === 'all') {
                    url.searchParams.delete('category');
                } else {
                    url.searchParams.set('category', activeCategory);
                }
                window.history.replaceState({}, '', url);
            }
        };

        const initialCategory = new URLSearchParams(window.location.search).get('category') || 'all';
        applyFilter(initialCategory, { updateUrl: false });

        filterButtons.forEach(button => {
            button.addEventListener('click', () => {
                applyFilter(button.dataset.filter || 'all');
            });
        });
    }

    // Latest Thoughts Bento Split (Featured Substack essay + X stream)
    const xPostsSection = document.querySelector('#latest-thoughts');
    const thoughtsBento = document.querySelector('[data-thoughts-bento]');
    const xPostsDivider = document.querySelector('[data-x-posts-divider]');

    if (xPostsSection && thoughtsBento) {
        const buildFeaturedArticleCard = article => {
            const card = document.createElement('article');
            card.className = 'thought-featured-card';

            const top = document.createElement('div');
            const meta = document.createElement('div');
            meta.className = 'thought-featured-meta';

            const kicker = document.createElement('span');
            kicker.className = 'thought-featured-kicker';
            const kickerIcon = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
            kickerIcon.setAttribute('width', '12');
            kickerIcon.setAttribute('height', '12');
            kickerIcon.setAttribute('viewBox', '0 0 24 24');
            kickerIcon.setAttribute('fill', 'currentColor');
            kickerIcon.setAttribute('aria-hidden', 'true');
            const kickerPath = document.createElementNS('http://www.w3.org/2000/svg', 'path');
            kickerPath.setAttribute('d', 'M22.539 8.242H1.46V5.406h21.08v2.836zM1.46 10.812V24L12 18.11 22.54 24V10.812H1.46zM22.54 0H1.46v2.836h21.08V0z');
            kickerIcon.append(kickerPath);
            kicker.append(kickerIcon, document.createTextNode(' Featured Essay · Substack'));

            const dateEl = document.createElement('span');
            dateEl.className = 'thought-featured-date';
            dateEl.textContent = article.date || '';

            meta.append(kicker, dateEl);

            const heading = document.createElement('h3');
            heading.className = 'thought-featured-title';
            const titleLink = document.createElement('a');
            titleLink.className = 'thought-featured-link';
            titleLink.href = article.url;
            titleLink.target = '_blank';
            titleLink.rel = 'noopener noreferrer';
            titleLink.textContent = article.title;
            heading.append(titleLink);

            const excerpt = document.createElement('p');
            excerpt.className = 'thought-featured-excerpt';
            excerpt.textContent = article.excerpt || '';

            top.append(meta, heading, excerpt);

            const footer = document.createElement('div');
            footer.className = 'thought-featured-footer';

            const tagsWrap = document.createElement('div');
            tagsWrap.className = 'thought-featured-tags';
            (Array.isArray(article.tags) ? article.tags.slice(0, 3) : []).forEach(tagText => {
                const tag = document.createElement('span');
                tag.className = 'thought-featured-tag';
                tag.textContent = tagText;
                tagsWrap.append(tag);
            });

            const cta = document.createElement('span');
            cta.className = 'thought-featured-cta';
            cta.setAttribute('aria-hidden', 'true');
            const ctaIcon = document.createElement('i');
            ctaIcon.className = 'fas fa-arrow-up-right-from-square';
            cta.append(document.createTextNode('Read on Substack '), ctaIcon);

            footer.append(tagsWrap, cta);
            card.append(top, footer);
            return card;
        };

        const buildXStreamCard = posts => {
            const stream = document.createElement('div');
            stream.className = 'thoughts-stream-card';

            posts.slice(0, 3).forEach(post => {
                const item = document.createElement('article');
                item.className = 'thought-stream-item';

                const link = document.createElement('a');
                link.className = 'thought-stream-link';
                link.href = post.url;
                link.target = '_blank';
                link.rel = 'noopener noreferrer';

                const meta = document.createElement('div');
                meta.className = 'thought-stream-meta';

                const handleWrap = document.createElement('span');
                handleWrap.className = 'thought-stream-handle';
                const xIcon = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
                xIcon.setAttribute('width', '13');
                xIcon.setAttribute('height', '13');
                xIcon.setAttribute('viewBox', '0 0 24 24');
                xIcon.setAttribute('fill', 'currentColor');
                xIcon.setAttribute('aria-hidden', 'true');
                const xPath = document.createElementNS('http://www.w3.org/2000/svg', 'path');
                xPath.setAttribute('d', 'M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z');
                xIcon.append(xPath);
                handleWrap.append(xIcon, document.createTextNode(post.handle || '@TheSyntaxSinner'));

                const dateWrap = document.createElement('span');
                dateWrap.className = 'thought-stream-date-wrap';
                const dateText = document.createElement('span');
                dateText.textContent = post.date || '';
                const arrowIcon = document.createElement('i');
                arrowIcon.className = 'fas fa-arrow-up-right-from-square';
                arrowIcon.setAttribute('aria-hidden', 'true');
                dateWrap.append(dateText, arrowIcon);

                meta.append(handleWrap, dateWrap);

                const body = document.createElement('p');
                body.className = 'thought-stream-text';
                body.textContent = post.text || 'Read this post directly on X.';

                link.append(meta, body);
                item.append(link);
                stream.append(item);
            });

            return stream;
        };

        const fetchThoughts = async () => {
            const controller = new AbortController();
            const timeoutId = window.setTimeout(() => controller.abort(), 4500);

            try {
                const response = await fetch('/api/thoughts', { signal: controller.signal });
                if (!response.ok) throw new Error('Thoughts API failed');
                return await response.json();
            } catch {
                const fallbackResponse = await fetch('/assets/data/thoughts.json', { cache: 'no-store' });
                if (!fallbackResponse.ok) throw new Error('Could not load thoughts data.');
                return await fallbackResponse.json();
            } finally {
                window.clearTimeout(timeoutId);
            }
        };

        fetchThoughts()
            .then(data => {
                const featuredArticle = data?.featuredArticle?.title && data?.featuredArticle?.url
                    ? data.featuredArticle
                    : null;
                const xPosts = Array.isArray(data?.xPosts)
                    ? data.xPosts.filter(post => post?.url)
                    : [];

                if (!featuredArticle && !xPosts.length) {
                    return;
                }

                thoughtsBento.replaceChildren();

                if (featuredArticle) {
                    thoughtsBento.append(buildFeaturedArticleCard(featuredArticle));
                } else {
                    thoughtsBento.classList.add('thoughts-bento-stream-only');
                }

                if (xPosts.length) {
                    thoughtsBento.append(buildXStreamCard(xPosts));
                }

                xPostsSection.hidden = false;
                if (xPostsDivider) xPostsDivider.hidden = false;
            })
            .catch(() => {
                xPostsSection.hidden = true;
                if (xPostsDivider) xPostsDivider.hidden = true;
            });
    }

    // Experience show more toggle
    const experienceList = document.querySelector('.experience-list');
    const experienceToggle = document.querySelector('.experience-toggle');

    if (experienceList && experienceToggle) {
        const experienceCards = Array.from(experienceList.querySelectorAll('.experience-card'));
        const initialVisibleCount = Number(experienceList.dataset.experienceLimit || 3);
        const shouldCollapse = experienceCards.length > initialVisibleCount;

        if (shouldCollapse) {
            experienceList.classList.add('is-collapsed');
            experienceCards.forEach((card, index) => {
                if (index >= initialVisibleCount) {
                    card.classList.add('is-hidden');
                }
            });

            experienceToggle.hidden = false;
            experienceToggle.textContent = 'Show earlier roles';
            experienceToggle.setAttribute('aria-expanded', 'false');

            experienceToggle.addEventListener('click', () => {
                const isExpanded = experienceList.classList.toggle('is-collapsed') === false;
                experienceToggle.textContent = isExpanded ? 'Show less' : 'Show earlier roles';
                experienceToggle.setAttribute('aria-expanded', String(isExpanded));
            });
        }
    }

    // Beyond Code Photography Lightbox (<dialog>)
    const lightbox = document.querySelector('#photo-lightbox');
    const photoTiles = Array.from(document.querySelectorAll('.beyond-mosaic-tile[data-lightbox-index]'));

    if (lightbox && photoTiles.length) {
        const lightboxImg = lightbox.querySelector('[data-lightbox-img]');
        const lightboxCount = lightbox.querySelector('[data-lightbox-count]');
        const lightboxClose = lightbox.querySelector('[data-lightbox-close]');
        const lightboxPrev = lightbox.querySelector('[data-lightbox-prev]');
        const lightboxNext = lightbox.querySelector('[data-lightbox-next]');
        let currentPhotoIndex = 0;

        const photos = photoTiles.map(tile => {
            const img = tile.querySelector('img');
            return {
                src: tile.dataset.fullSrc || img?.src || '',
                alt: img?.alt || 'Photography frame'
            };
        });

        const showPhotoAt = index => {
            currentPhotoIndex = (index + photos.length) % photos.length;
            const photo = photos[currentPhotoIndex];
            if (lightboxImg) {
                lightboxImg.src = photo.src;
                lightboxImg.alt = photo.alt;
            }
            if (lightboxCount) {
                lightboxCount.textContent = `${currentPhotoIndex + 1} / ${photos.length}`;
            }
        };

        photoTiles.forEach(tile => {
            tile.addEventListener('click', () => {
                const idx = Number(tile.dataset.lightboxIndex || 0);
                showPhotoAt(idx);
                lightbox.showModal();
            });
        });

        lightboxClose?.addEventListener('click', () => lightbox.close());
        lightboxPrev?.addEventListener('click', () => showPhotoAt(currentPhotoIndex - 1));
        lightboxNext?.addEventListener('click', () => showPhotoAt(currentPhotoIndex + 1));

        lightbox.addEventListener('keydown', event => {
            if (event.key === 'ArrowLeft') {
                event.preventDefault();
                showPhotoAt(currentPhotoIndex - 1);
            } else if (event.key === 'ArrowRight') {
                event.preventDefault();
                showPhotoAt(currentPhotoIndex + 1);
            }
        });

        // Light-dismiss fallback for browsers without closedby attribute support (e.g., Safari)
        if (!('closedBy' in HTMLDialogElement.prototype)) {
            const outside = e => {
                const r = lightbox.getBoundingClientRect();
                return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
            };
            let pressedOutside = false;
            lightbox.addEventListener('pointerdown', e => {
                pressedOutside = outside(e);
            });
            lightbox.addEventListener('pointerup', e => {
                if (pressedOutside && outside(e)) {
                    lightbox.close();
                }
            });
        }
    }
});
