document.addEventListener('DOMContentLoaded', () => {
    const terminalOverlay = document.querySelector('[data-terminal]');
    const terminalLaunchers = document.querySelectorAll('[data-terminal-launch]');
    const terminalShell = terminalOverlay?.querySelector('.terminal-shell');
    const terminalInput = terminalOverlay?.querySelector('.terminal-input');
    const terminalScreen = terminalOverlay?.querySelector('.terminal-screen');
    const terminalClose = terminalOverlay?.querySelector('.terminal-close');
    const terminalRun = terminalOverlay?.querySelector('.terminal-run');
    const terminalChips = terminalOverlay?.querySelectorAll('[data-terminal-chip]') || [];
    const terminalThemePills = terminalOverlay?.querySelectorAll('[data-terminal-theme]') || [];

    const syncTerminalViewportHeight = () => {
        const viewport = window.visualViewport;
        const viewportHeight = Math.max(280, Math.round(viewport?.height || window.innerHeight));
        const offsetTop = Math.max(0, Math.round(viewport?.offsetTop || 0));

        document.documentElement.style.setProperty('--terminal-vh', `${viewportHeight}px`);
        document.documentElement.style.setProperty('--terminal-offset-top', `${offsetTop}px`);
    };

    const terminalHistory = [];
    let terminalHistoryIndex = -1;
    let terminalBooted = false;
    let activeMiniGame = null;
    let pendingTerminalPrompt = null;
    let pendingThemePrompt = false;
    let pendingVimMode = false;
    let lockedScrollY = 0;
    let commandsRun = 0;
    let sessionStartedAt = Date.now();
    let bestGuessScore = null;
    const rpsScore = { wins: 0, losses: 0, draws: 0 };
    const availableThemes = ['default', 'matrix', 'amber'];

    let cachedIp = null;
    let cachedIpLocation = null;
    let cachedProjects = null;
    let cachedThoughts = null;

    const escapeHtml = (value = '') => String(value)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');

    const linkifyEscaped = (escapedText = '') => {
        if (!escapedText) return '';
        const urlRegex = /(https?:\/\/[^\s<>"']+)/gi;
        const emailRegex = /\b([a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,})\b/gi;

        const withUrls = escapedText.replace(urlRegex, (rawMatch) => {
            let cleanUrl = rawMatch;
            let trailing = '';
            while (cleanUrl.length > 0 && /[),.;!?\]'"]$/.test(cleanUrl)) {
                trailing = cleanUrl.slice(-1) + trailing;
                cleanUrl = cleanUrl.slice(0, -1);
            }
            if (!cleanUrl) return rawMatch;
            return `<a href="${cleanUrl}" target="_blank" rel="noopener noreferrer">${cleanUrl}</a>${trailing}`;
        });

        // Avoid matching email addresses already inside HTML tags or href attributes.
        return withUrls
            .split(/(<a\b[^>]*>.*?<\/a>)/gi)
            .map((segment) => (segment.startsWith('<a ')
                ? segment
                : segment.replace(emailRegex, '<a href="mailto:$1">$1</a>')))
            .join('');
    };

    const addTerminalLine = (text, options = {}) => {
        if (!terminalScreen) return null;
        const line = document.createElement('div');
        line.className = 'terminal-line';
        if (options.variant) {
            line.classList.add(`terminal-line--${options.variant}`);
        }

        const outputRaw = options.output ?? text ?? '';
        const parts = [];
        if (options.prompt) {
            parts.push(`<span class="prompt">${escapeHtml(options.prompt)}</span>`);
        }
        if (options.cmd !== undefined && options.cmd !== '') {
            parts.push(` <span class="cmd">${escapeHtml(options.cmd)}</span>`);
        }
        if (outputRaw !== '') {
            const safeEscaped = escapeHtml(outputRaw);
            const html = options.rawLinks === false ? safeEscaped : linkifyEscaped(safeEscaped);
            parts.push(`<span class="output">${html}</span>`);
        }

        line.innerHTML = parts.join('');
        terminalScreen.appendChild(line);
        terminalScreen.scrollTop = terminalScreen.scrollHeight;
        return line;
    };

    const addTerminalCard = (cardSpec) => {
        if (!terminalScreen || !cardSpec) return;
        const makeCard = ({ heading = '', rows = [] }) => {
            const card = document.createElement('div');
            card.className = 'terminal-card';
            if (heading) {
                const h = document.createElement('div');
                h.className = 'terminal-card-heading';
                h.textContent = heading;
                card.appendChild(h);
            }
            rows.forEach((row) => {
                const r = document.createElement('div');
                r.className = 'terminal-card-row';
                if (typeof row === 'string') {
                    r.innerHTML = linkifyEscaped(escapeHtml(row));
                } else {
                    const label = row.label ? `<strong>${escapeHtml(row.label)}</strong>` : '';
                    const sep = row.label && row.value ? ' — ' : '';
                    const val = row.value ? linkifyEscaped(escapeHtml(row.value)) : '';
                    r.innerHTML = `${label}${sep}${val}`;
                }
                card.appendChild(r);
            });
            return card;
        };

        if (Array.isArray(cardSpec.__terminalCards)) {
            const grid = document.createElement('div');
            grid.className = 'terminal-card-grid';
            cardSpec.__terminalCards.forEach((item) => grid.appendChild(makeCard(item)));
            terminalScreen.appendChild(grid);
            if (cardSpec.footer) {
                addTerminalLine(cardSpec.footer, { output: cardSpec.footer, variant: 'muted' });
            }
        } else if (cardSpec.__terminalCard) {
            terminalScreen.appendChild(makeCard(cardSpec.__terminalCard));
        }
        terminalScreen.scrollTop = terminalScreen.scrollHeight;
    };

    const renderTerminalPayload = (payload, variant = '') => {
        if (payload && typeof payload === 'object' && (payload.__terminalCard || payload.__terminalCards)) {
            addTerminalCard(payload);
            return;
        }
        const normalized = Array.isArray(payload) ? payload : [String(payload)];
        normalized.forEach((entry) => addTerminalLine(entry, { output: entry, variant }));
    };

    const replaceLineWithOutputs = (pendingLine, payload, variant = '') => {
        if (pendingLine && pendingLine.parentNode) {
            pendingLine.remove();
        }
        renderTerminalPayload(payload, variant);
    };

    const addTerminalHelpColumns = () => {
        if (!terminalScreen) return;

        const aboutCommands = [
            'whoami — bio & intro (--verbose for more)',
            'ask <question> — chat with me in terminal mode',
            'now — current focus & life',
            'experience — 6+ yr career timeline',
            'ships [category] — featured or filtered projects',
            'grep <keyword> — search all 19 projects',
            'stack / uses — core tools & architecture',
            'thoughts / x — Substack essay & recent X posts',
            'beyond — cycling, @jiltedsnowman photos & languages',
            'open <target> — open project, social, or section',
            'copy <target> — copy email or link to clipboard',
            'resume / contact — links & availability',
        ];

        const shellAndFunCommands = [
            'ls [-a] [projects] — explore virtual files',
            'cat <file|slug> — read file or project details',
            'weather [city] — live weather (worldwide)',
            'ip / ping — network IP & HTTP latency',
            'theme [name] — default, matrix, amber',
            'game — guess the number (1–100)',
            'rps [move] — rock, paper, scissors',
            'coin / roll [d20] — flip coin or roll dice',
            'cowsay <text> — ASCII mascot message',
            'advice / fact / joke / fortune — internet & dev wit',
            'stats / time / date / tz / clear / exit — utilities',
        ];

        const renderItem = (item) => {
            const safe = escapeHtml(item);
            const match = safe.match(/^([^—]+?)\s—\s(.+)$/);
            const row = document.createElement('div');
            row.className = 'terminal-help-item';
            row.innerHTML = match
                ? `<span class="terminal-hint-command">${match[1]}</span> <span class="terminal-hint-separator">—</span> ${match[2]}`
                : linkifyEscaped(safe);
            return row;
        };

        const renderColumn = (title, items) => {
            const column = document.createElement('div');
            column.className = 'terminal-help-column';

            const heading = document.createElement('div');
            heading.className = 'terminal-help-heading';
            heading.textContent = title;
            column.appendChild(heading);

            items.forEach((item) => column.appendChild(renderItem(item)));
            return column;
        };

        const wrapper = document.createElement('div');
        wrapper.className = 'terminal-help-grid';
        wrapper.append(
            renderColumn('Talk & Portfolio', aboutCommands),
            renderColumn('Shell, Tools & Fun', shellAndFunCommands)
        );

        terminalScreen.appendChild(wrapper);
        addTerminalLine('Tip: press Tab to autocomplete, or just ask a natural question.', {
            output: 'Tip: press Tab to autocomplete, or just ask a natural question.',
            variant: 'muted',
        });
        terminalScreen.scrollTop = terminalScreen.scrollHeight;
    };

    const printTerminalIntro = () => {
        if (terminalBooted) return;
        addTerminalLine('srinivasa.dev interactive shell initialized', { variant: 'accent' });
        addTerminalLine(terminalMotdLines[Math.floor(Math.random() * terminalMotdLines.length)], { variant: 'muted' });
        addTerminalLine("Type 'help', press Tab to autocomplete, or say 'hi' / 'ask why flutter'.");
        terminalBooted = true;
    };

    const applyTerminalTheme = (themeName) => {
        if (!terminalShell) return false;
        const mapped = themeName === 'mono' ? 'default' : themeName;
        const normalizedTheme = availableThemes.includes(mapped) ? mapped : 'default';
        terminalShell.dataset.theme = normalizedTheme;
        terminalThemePills.forEach((pill) => {
            const isMatch = pill.getAttribute('data-terminal-theme') === normalizedTheme;
            pill.classList.toggle('is-active', isMatch);
            pill.setAttribute('aria-pressed', String(isMatch));
        });
        try {
            window.localStorage.setItem('terminal-theme', normalizedTheme);
        } catch {
            // Ignore storage errors in restricted contexts.
        }
        return true;
    };

    const restoreTerminalTheme = () => {
        try {
            const savedTheme = window.localStorage.getItem('terminal-theme');
            if (savedTheme && availableThemes.includes(savedTheme)) {
                applyTerminalTheme(savedTheme);
                return;
            }
        } catch {
            // Ignore storage errors.
        }
        applyTerminalTheme('default');
    };

    const formatTimeString = () => new Intl.DateTimeFormat(undefined, {
        hour: 'numeric',
        minute: '2-digit',
        second: '2-digit',
        timeZoneName: 'short',
    }).format(new Date());

    const formatDateString = () => new Intl.DateTimeFormat(undefined, {
        weekday: 'short',
        month: 'short',
        day: 'numeric',
        year: 'numeric',
    }).format(new Date());

    const fetchWithTimeout = (url, options = {}, timeoutMs = 4500) => {
        const controller = new AbortController();
        const id = window.setTimeout(() => controller.abort(), timeoutMs);
        return fetch(url, { ...options, signal: controller.signal })
            .finally(() => window.clearTimeout(id));
    };

    const terminalJokes = [
        'Why do programmers prefer dark mode? Because light attracts bugs.',
        'There are 10 kinds of people in tech: those who know binary and those who fake confidence.',
        'I would tell you a UDP joke, but you might not get it.',
        'A clean deploy is just a bug with good timing.',
        'My code does not have bugs. It develops surprise features.',
        'Hardware is just software that gave up on flexibility.',
        'The best debugger is still a full night of sleep. Very limited availability though.',
    ];

    const terminalFortunes = [
        'Fortune says: ship the boring version first. Fancy can earn its turn later.',
        'Fortune says: if it works on the first try, check what you forgot.',
        'Fortune says: elegant code is usually deleted code.',
        'Fortune says: the spec was not wrong, just creatively interpreted.',
        'Fortune says: today is a good day to rename something dangerous.',
    ];

    const terminalMotdLines = [
        'build status: clean, caffeinated, deployable',
        'terminal online. bugs currently pretending to behave.',
        'today feels like a good day to ship without drama.',
        'systems nominal. ambition slightly above baseline.',
        'all green. suspicious, but welcome.',
        'runtime stable. ideas unstable in a useful way.',
    ];

    const fallbackProjects = [
        {
            id: 'bitebook',
            title: 'Bitebook',
            category: 'web',
            featured: true,
            summary: 'An independent, map-centric personal food journal across Mysuru, Bengaluru, and Hyderabad featuring custom Leaflet pins, bounding-box search, and native English, Kannada, and Hindi localization.',
            tags: ['Web', 'Leaflet', 'Localization'],
            links: { primary: 'https://thebitebook.in', live: 'https://thebitebook.in' },
        },
        {
            id: 'over-the-horizon',
            title: 'Over The Horizon',
            category: 'web',
            featured: true,
            summary: 'An indie 3D low-poly planetary driving odyssey built with Three.js and WebGL. Explore 9 miniature spherical planets with custom gravity physics and procedural WebAudio soundscapes.',
            tags: ['Three.js', 'WebGL', 'Game Dev'],
            links: { primary: 'https://overthehorizon.srinivasa.dev/', live: 'https://overthehorizon.srinivasa.dev/', repo: 'https://github.com/srinivasa-dev/over-the-horizon' },
        },
        {
            id: 'daily-kannada',
            title: 'Daily Kannada',
            category: 'mobile',
            featured: true,
            summary: 'A Flutter mobile app and web companion helping non-Kannada speakers learn everyday phrases through flashcards, quick translate, search, and text-to-speech pronunciation.',
            tags: ['Flutter', 'Dart', 'Google Play'],
            links: { primary: 'https://play.google.com/store/apps/details?id=dev.srinivasa.dailykannada' },
        },
        {
            id: 'crusader-home-server',
            title: 'Crusader Home Server',
            category: 'ai-systems',
            featured: true,
            summary: 'A headless 24/7 Mac mini Ubuntu home cloud (CasaOS, Nextcloud, MariaDB, Redis) paired with Crusader Brain—a 100% offline AI photo, OCR, face, and document search engine.',
            tags: ['Ubuntu', 'Nextcloud', 'Offline AI'],
            links: {},
        },
        {
            id: 'retromp4fixer',
            title: 'RetroMP4 Fixer',
            category: 'tools-iot',
            featured: true,
            summary: 'A 100% private in-browser video and audio repair utility for vintage JXD, Dingoo, and 2000s handheld recordings powered by WebAssembly FFmpeg with zero server uploads.',
            tags: ['WebAssembly', 'FFmpeg', 'Web'],
            links: { primary: 'https://retromp4fixer.srinivasa.dev', repo: 'https://github.com/srinivasa-dev/retromp4fixer' },
        },
        {
            id: 'wheel-slider',
            title: 'wheel_slider',
            category: 'mobile',
            featured: true,
            summary: 'A highly customizable Dart and Flutter package that renders smooth wheel-like scrolling pickers with extensive customization options across mobile, web, and desktop.',
            tags: ['Flutter', 'Dart', 'pub.dev'],
            links: { primary: 'https://pub.dev/packages/wheel_slider', repo: 'https://github.com/srinivasa-dev/wheel_slider' },
        },
    ];

    const loadProjects = async () => {
        if (cachedProjects) return cachedProjects;
        try {
            const response = await fetchWithTimeout('/assets/data/projects.json', { cache: 'default' }, 4000);
            if (!response.ok) throw new Error('projects unavailable');
            const parsed = await response.json();
            if (Array.isArray(parsed) && parsed.length) {
                cachedProjects = parsed;
                return cachedProjects;
            }
        } catch {
            // Fall back to curated featured list offline.
        }
        return fallbackProjects;
    };

    const loadThoughts = async () => {
        if (cachedThoughts) return cachedThoughts;
        for (const endpoint of ['/api/thoughts', '/assets/data/thoughts.json']) {
            try {
                const response = await fetchWithTimeout(endpoint, { cache: 'no-store' }, 4000);
                if (!response.ok) continue;
                const data = await response.json();
                if (data && (data.featuredArticle || Array.isArray(data.articles))) {
                    cachedThoughts = data;
                    return cachedThoughts;
                }
            } catch {
                // Try fallback source.
            }
        }
        return null;
    };

    const virtualFiles = {
        'about.txt': () => [
            'Name: Srinivasa Yadav (srinivasa-dev)',
            'Role: Flutter Developer & Cloud Frontend Engineer @ NexTurn (6+ years)',
            'Location: Bengaluru, India (IST · UTC+5:30)',
            'Education: B.E in Information Science & Engineering',
            'Focus: High-performance Flutter apps, Bloc/Provider/GetX, Firebase, Node.js/TypeScript, WebGL & Offline AI tools.',
        ],
        'experience.log': () => [
            '[Dec 2024 – Present] NexTurn · Cloud Frontend Engineer',
            '  -> Up to 3x runtime speedup, ~33% smaller APK, Bloc/Provider/GetX architecture, GenAI tooling',
            '[May 2023 – Dec 2024] ChefKart · Software Engineer',
            '  -> Bug-free rate 83% -> 99%, 40% faster loads, 90% partner issues resolved <24h',
            '[Jul 2022 – Jan 2023] A.P. Moller - Maersk · Associate Software Engineer',
            '  -> Flutter performance improvements, 30% faster load speed',
            '[Sep 2020 – Feb 2022] 1985 Web Solutions · Software Engineer',
            '  -> Flutter + Django apps (CalUp, Stamp, Stockal)',
            '[Jan 2020 – Apr 2020] ISRO · Onboard Software Development Group',
            '  -> Satellite thermal management database & telemetry web tool',
        ],
        'socials.json': () => [
            '{',
            '  "website": "https://srinivasa.dev",',
            '  "github": "https://github.com/srinivasa-dev",',
            '  "linkedin": "https://linkedin.com/in/srinivasa-yadav",',
            '  "substack": "https://sriyadav.substack.com/t/tech",',
            '  "unsplash": "https://unsplash.com/@jiltedsnowman",',
            '  "email": "hello@srinivasa.dev"',
            '}',
        ],
        'beyond-code.json': () => [
            '{',
            '  "cycling": "Endurance road cycling tracked on Strava + built strava-ai-worker",',
            '  "photography": "Street, sky & architectural photos on https://unsplash.com/@jiltedsnowman",',
            '  "gaming": "PC/indie gaming & 3D worlds (inspired Over The Horizon)",',
            '  "languages": ["English", "Kannada", "Telugu", "Hindi"]',
            '}',
        ],
        'resume.pdf': () => [
            'PDF binary skipped — grab the readable version here:',
            'https://srinivasa.dev/srinivasa-resume.pdf',
            'Tip: run `open resume` or `copy resume`.',
        ],
        '.secret': () => [
            'You checked `ls -a` like a true terminal nerd.',
            'Easter eggs unlocked: try `vim`, `:wq`, `rm -rf /`, `cowsay namaskara`, `42`, or `rps rock`.',
        ],
        '.motd': () => [
            terminalMotdLines[Math.floor(Math.random() * terminalMotdLines.length)],
        ],
    };

    const qaTopics = [
        {
            match: /(flutter|dart|state|bloc|provider|getx|wheel|package|mobile)/i,
            reply: [
                'Flutter & Dart are my home turf — 6+ years shipping production apps across startups and enterprise.',
                'At NexTurn we pushed up to 3x faster runtime and ~33% smaller app sizes with strict Bloc/Provider/GetX patterns.',
                'I also maintain `wheel_slider` on pub.dev: https://pub.dev/packages/wheel_slider',
            ],
        },
        {
            match: /(crusader|server|mac mini|homelab|offline|ai|ocr|llm|llama)/i,
            reply: [
                'Crusader Home Server is my 24/7 headless Mac mini running Ubuntu, CasaOS, Nextcloud, MariaDB & Redis.',
                'On top of it sits Crusader Brain — a 100% offline AI engine doing photo, OCR, face, and document search locally.',
            ],
        },
        {
            match: /(horizon|three|webgl|game|planet|retro|mp4|wasm|ffmpeg|bitebook|food|kannada|strava)/i,
            reply: [
                'Beyond mobile client work, I love weird, crafted side builds:',
                '• Bitebook — map-first food journal (https://thebitebook.in)',
                '• Over The Horizon — 9 miniature 3D WebGL planets (https://overthehorizon.srinivasa.dev/)',
                '• RetroMP4 Fixer — 100% browser WASM FFmpeg repair tool (https://retromp4fixer.srinivasa.dev)',
                '• Strava AI Worker & Daily Kannada on Play Store. Run `ships all` to see all 19!',
            ],
        },
        {
            match: /(work|career|job|nexturn|chefkart|maersk|isro|1985|experience|resume|degree|college|education)/i,
            reply: [
                'Currently Cloud Frontend Engineer @ NexTurn (Dec 2024–Present).',
                'Previously ChefKart (83% -> 99% bug-free, 40% faster loads), Maersk (30% speedup), 1985 Web Solutions, and ISRO.',
                'I hold a B.E in Information Science & Engineering. Run `experience` or `open resume` for full details.',
            ],
        },
        {
            match: /(hire|freelance|available|availability|collaborat|project|contact|reach|email|timezone|time zone|bengaluru|bangalore|city|live)/i,
            reply: [
                'Based in Bengaluru (IST · UTC+5:30). Happy to chat about high-craft Flutter builds, performance cleanups, or ambitious prototypes.',
                'Best way to reach me: mailto:hello@srinivasa.dev (or run `copy email`).',
            ],
        },
        {
            match: /(hobby|hobbies|cycling|cycle|ride|photo|photography|unsplash|camera|music|gaming|language|speak|kannada|telugu|hindi)/i,
            reply: [
                'Off the keyboard: long road rides logged on Strava, street/architecture photography on Unsplash (@jiltedsnowman), and gaming.',
                'I speak English, Kannada, Telugu, and Hindi — and built Daily Kannada to help folks pick up everyday phrases.',
            ],
        },
        {
            match: /(tabs|spaces|vim|vscode|ide|editor|dark mode|light mode|coffee|chai|tea)/i,
            reply: [
                'Spaces for Dart formatting (2 spaces courtesy of `dart format`), dark mode for terminals & IDEs, monochrome for portfolios, and strong coffee before profiling sessions.',
            ],
        },
        {
            match: /(who are you|about you|yourself|intro|introduce)/i,
            reply: [
                "Hey! I'm Srinivasa Yadav — Flutter developer in Bengaluru with 6+ years building mobile apps, WebGL toys, self-hosted AI tools, and open-source Dart packages.",
                "Run `ships` to see my favorite builds or `ask` me about Flutter, Crusader, cycling, or ISRO!",
            ],
        },
    ];

    const answerConversational = (rawText) => {
        const cleaned = rawText.trim();
        for (const topic of qaTopics) {
            if (topic.match.test(cleaned)) {
                return topic.reply;
            }
        }
        return [
            `Good question ("${cleaned}"), though this shell only knows my portfolio trivia so far.`,
            'Try asking about Flutter, NexTurn, ChefKart, ISRO, Crusader, Bitebook, photography, or hiring — or run `help`.',
        ];
    };

    const getPublicIp = async () => {
        if (cachedIp) return cachedIp;
        const providers = [
            async () => {
                const res = await fetchWithTimeout('https://api64.ipify.org?format=json', { cache: 'no-store' });
                if (!res.ok) throw new Error('ipify failed');
                return (await res.json())?.ip || null;
            },
            async () => {
                const res = await fetchWithTimeout('https://api.ipify.org?format=json', { cache: 'no-store' });
                if (!res.ok) throw new Error('ipify4 failed');
                return (await res.json())?.ip || null;
            },
            async () => {
                const res = await fetchWithTimeout('https://ipapi.co/ip/', { cache: 'no-store', headers: { Accept: 'text/plain' } });
                if (!res.ok) throw new Error('ipapi failed');
                return (await res.text()).trim() || null;
            },
        ];
        for (const provider of providers) {
            try {
                const ip = await provider();
                if (ip) {
                    cachedIp = ip;
                    return ip;
                }
            } catch {
                // Try next provider.
            }
        }
        throw new Error('ip unavailable');
    };

    const getIpv4AndIpv6 = async () => {
        const [ipv4, ipv6] = await Promise.allSettled([
            fetchWithTimeout('https://api.ipify.org?format=json', { cache: 'no-store' })
                .then((r) => (r.ok ? r.json() : Promise.reject()))
                .then((d) => d?.ip || null),
            fetchWithTimeout('https://api64.ipify.org?format=json', { cache: 'no-store' })
                .then((r) => (r.ok ? r.json() : Promise.reject()))
                .then((d) => d?.ip || null),
        ]);
        return {
            ipv4: ipv4.status === 'fulfilled' ? ipv4.value : null,
            ipv6: ipv6.status === 'fulfilled' ? ipv6.value : null,
        };
    };

    const weatherCodeMap = {
        0: 'clear sky',
        1: 'mainly clear',
        2: 'partly cloudy',
        3: 'overcast',
        45: 'foggy',
        48: 'depositing rime fog',
        51: 'light drizzle',
        53: 'moderate drizzle',
        55: 'dense drizzle',
        61: 'slight rain',
        63: 'moderate rain',
        65: 'heavy rain',
        71: 'slight snow',
        73: 'moderate snow',
        75: 'heavy snow',
        80: 'rain showers',
        81: 'strong rain showers',
        82: 'violent rain showers',
        95: 'thunderstorm',
    };

    const getWeatherSummaryForCity = async (cityQuery) => {
        const geocodeUrl = new URL('https://geocoding-api.open-meteo.com/v1/search');
        geocodeUrl.searchParams.set('name', cityQuery);
        geocodeUrl.searchParams.set('count', '5');
        geocodeUrl.searchParams.set('language', 'en');
        geocodeUrl.searchParams.set('format', 'json');

        const geocodeResponse = await fetchWithTimeout(geocodeUrl.toString(), {
            cache: 'no-store',
            headers: { Accept: 'application/json' },
        }, 5000);
        if (!geocodeResponse.ok) throw new Error('city geocoding failed');

        const geocodeData = await geocodeResponse.json();
        const results = Array.isArray(geocodeData?.results) ? geocodeData.results : [];
        const matchedCity = results.find((r) => (
            typeof r?.latitude === 'number' && typeof r?.longitude === 'number'
        ));
        if (!matchedCity) throw new Error('city not found');

        const weatherUrl = new URL('https://api.open-meteo.com/v1/forecast');
        weatherUrl.searchParams.set('latitude', String(matchedCity.latitude));
        weatherUrl.searchParams.set('longitude', String(matchedCity.longitude));
        weatherUrl.searchParams.set('current', 'temperature_2m,apparent_temperature,weather_code,wind_speed_10m');
        weatherUrl.searchParams.set('timezone', 'auto');

        const response = await fetchWithTimeout(weatherUrl.toString(), {
            cache: 'no-store',
            headers: { Accept: 'application/json' },
        }, 5000);
        if (!response.ok) throw new Error('weather lookup failed');

        const current = (await response.json())?.current;
        if (!current) throw new Error('weather unavailable');

        const condition = weatherCodeMap[current.weather_code] || 'mixed weather';
        const temperature = Math.round(current.temperature_2m);
        const feelsLike = Math.round(current.apparent_temperature);
        const wind = Math.round(current.wind_speed_10m);
        const placeLabel = [matchedCity.name, matchedCity.admin1, matchedCity.country].filter(Boolean).join(', ');

        return [
            `Weather in ${placeLabel}: ${condition}, ${temperature}°C.`,
            `Feels like ${feelsLike}°C with wind around ${wind} km/h.`,
        ];
    };

    const startGuessGame = () => {
        activeMiniGame = {
            type: 'guess',
            target: Math.floor(Math.random() * 100) + 1,
            attempts: 0,
        };
        return [
            'Mini game started: guess the number (1 to 100).',
            'Type a number, or `quit` / `cancel` to stop.',
        ];
    };

    const handleGuessGame = (rawInput) => {
        if (!activeMiniGame || activeMiniGame.type !== 'guess') return null;
        const normalized = rawInput.trim().toLowerCase();
        if (['quit', 'quit game', 'exit game', 'cancel', 'q', 'stop'].includes(normalized)) {
            const reveal = activeMiniGame.target;
            activeMiniGame = null;
            return [`Game closed (number was ${reveal}). Pride mostly intact.`];
        }

        const guess = Number.parseInt(normalized, 10);
        if (!Number.isInteger(guess) || guess < 1 || guess > 100 || String(guess) !== normalized) {
            return ['Enter a whole number from 1 to 100, or type `cancel` to leave game mode.'];
        }

        activeMiniGame.attempts += 1;
        if (guess === activeMiniGame.target) {
            const attempts = activeMiniGame.attempts;
            bestGuessScore = bestGuessScore === null ? attempts : Math.min(bestGuessScore, attempts);
            activeMiniGame = null;
            return [
                `Spot on! The number was ${guess}.`,
                `Solved in ${attempts} ${attempts === 1 ? 'try' : 'tries'} (session best: ${bestGuessScore}).`,
            ];
        }

        const distance = Math.abs(guess - activeMiniGame.target);
        const direction = guess < activeMiniGame.target ? 'Too low' : 'Too high';
        return [distance <= 3 ? `${direction}, burning hot!` : distance <= 8 ? `${direction}, getting warmer.` : `${direction}.`];
    };

    const renderCowsay = (rawText) => {
        const msg = rawText.trim() || terminalJokes[Math.floor(Math.random() * terminalJokes.length)];
        const capped = msg.length > 42 ? `${msg.slice(0, 39)}...` : msg;
        const border = '-'.repeat(capped.length + 2);
        return [
            ` ${border}`,
            `< ${capped} >`,
            ` ${border}`,
            '        \\   ^__^',
            '         \\  (oo)\\_______',
            '            (__)\\       )\\/\\',
            '                ||----w |',
            '                ||     ||',
        ];
    };

    const playRps = (arg = '') => {
        const moves = ['rock', 'paper', 'scissors'];
        const aliases = { r: 'rock', p: 'paper', s: 'scissors' };
        const clean = arg.trim().toLowerCase();
        const playerMove = aliases[clean] || (moves.includes(clean) ? clean : '');
        const chosen = playerMove || moves[Math.floor(Math.random() * moves.length)];
        const bot = moves[Math.floor(Math.random() * moves.length)];

        let outcome = 'Draw!';
        if (chosen === bot) {
            rpsScore.draws += 1;
        } else if (
            (chosen === 'rock' && bot === 'scissors') ||
            (chosen === 'paper' && bot === 'rock') ||
            (chosen === 'scissors' && bot === 'paper')
        ) {
            rpsScore.wins += 1;
            outcome = 'You win!';
        } else {
            rpsScore.losses += 1;
            outcome = 'I win!';
        }
        const prefix = playerMove ? `You: ${chosen}` : `Random pick: ${chosen}`;
        return [
            `${prefix} vs Me: ${bot} -> ${outcome}`,
            `Score: ${rpsScore.wins}W - ${rpsScore.losses}L - ${rpsScore.draws}D`,
        ];
    };

    const rollDice = (arg = '') => {
        const spec = arg.trim().toLowerCase() || '1d6';
        const match = spec.match(/^(\d*)d(\d+)$/);
        if (!match) {
            return ['Usage: `roll` or `roll 2d6` or `roll d20` (up to 10 dice, d100 max).'];
        }
        const count = Math.min(10, Math.max(1, Number.parseInt(match[1] || '1', 10)));
        const sides = Math.min(100, Math.max(2, Number.parseInt(match[2], 10)));
        const rolls = Array.from({ length: count }, () => Math.floor(Math.random() * sides) + 1);
        const total = rolls.reduce((a, b) => a + b, 0);
        return [`Rolled ${count}d${sides}: [${rolls.join(', ')}] -> Total: ${total}`];
    };

    const openUrlSafely = (url, label) => {
        if (url.startsWith('#')) {
            const targetEl = document.querySelector(url);
            closeTerminal();
            if (targetEl) {
                window.setTimeout(() => {
                    targetEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
                }, 40);
                return [`Jumping to ${label || url} section.`];
            }
            window.location.href = `/${url}`;
            return [`Navigating to /${url}`];
        }

        if (url.startsWith('/') && !url.endsWith('.pdf')) {
            closeTerminal();
            window.location.href = url;
            return [`Navigating to ${url}`];
        }

        const win = window.open(url, '_blank', 'noopener,noreferrer');
        return win
            ? [`Opened ${label || url}: ${url}`]
            : [`Popup blocked — click directly: ${url}`];
    };

    const findProjectByQuery = (projects, query) => {
        const norm = query.trim().toLowerCase().replace(/^projects\//, '');
        if (!norm) return null;
        return projects.find((p) => p.id.toLowerCase() === norm)
            || projects.find((p) => p.title.toLowerCase() === norm)
            || projects.find((p) => p.id.toLowerCase().includes(norm) || p.title.toLowerCase().includes(norm));
    };

    const copyToClipboard = async (value, label) => {
        try {
            if (navigator.clipboard?.writeText) {
                await navigator.clipboard.writeText(value);
                return [`Copied ${label} (${value}) to clipboard.`];
            }
        } catch {
            // Clipboard API may be blocked without permission.
        }
        return [`Copy directly: ${value}`];
    };

    const formatUptime = () => {
        const sec = Math.max(1, Math.floor((Date.now() - sessionStartedAt) / 1000));
        const m = Math.floor(sec / 60);
        const s = sec % 60;
        return m > 0 ? `${m}m ${s}s` : `${s}s`;
    };

    const commandHelpDetails = {
        ask: 'ask <question> — Ask about Flutter, NexTurn, ChefKart, ISRO, Crusader, Bitebook, cycling, or availability.',
        weather: 'weather [city] — Fetch current weather for any city (e.g. `weather Tokyo`, `weather Paris`).',
        ships: 'ships [all|mobile|web|ai|tools] — List featured projects, all 19 projects, or filter by category.',
        grep: 'grep <keyword> — Search across all 19 projects by title, summary, or tag (e.g. `grep three`).',
        cat: 'cat <file|project-slug> — Read virtual files (`about.txt`, `experience.log`, `.secret`) or a project card.',
        ls: 'ls [-a] [projects] — List virtual files (use `-a` for hidden files or `ls projects`).',
        open: 'open <target> — Jump to a section, project (`open bitebook`), profile (`open github`), or `open resume`.',
        copy: 'copy <email|github|linkedin|substack|unsplash|resume|site> — Copy a link to clipboard.',
        theme: 'theme [default|matrix|amber] — Switch color scheme cleanly.',
        rps: 'rps [rock|paper|scissors] — Play Rock–Paper–Scissors (tracks your session score).',
        roll: 'roll [NdS] — Roll dice (e.g. `roll d20`, `roll 2d6`).',
        cowsay: 'cowsay [message] — ASCII cow says your text (or a random programmer joke).',
    };

    const terminalCommands = {
        help: (args) => {
            const topic = args.trim().toLowerCase();
            if (topic && commandHelpDetails[topic]) {
                return [commandHelpDetails[topic]];
            }
            return null; // Signal addTerminalHelpColumns()
        },
        hi: () => [
            'Namaskara! Welcome to my terminal.',
            'Type `whoami`, `ships`, or just talk to me — e.g. `ask why flutter` or `ask what is crusader`.',
        ],
        hello: () => terminalCommands.hi(),
        hey: () => terminalCommands.hi(),
        yo: () => terminalCommands.hi(),
        namaskara: () => terminalCommands.hi(),
        thanks: () => ['Anytime! Let me know if you want to build something cool together (`contact`).'],
        cool: () => ['Wait until you inspect `cat .secret` or launch `game`.'],
        nice: () => ['Appreciate it. Try `over-the-horizon` (`open over-the-horizon`) if you like 3D WebGL.'],
        bye: () => ['Catch you later! Run `exit` whenever you want to return to the page.'],

        ask: (args) => (args.trim()
            ? { __terminalCard: { heading: 'Srinivasa', rows: answerConversational(args) } }
            : ['Ask me anything! Example: `ask why flutter`, `ask tell me about isro`, or `ask are you available`.']),

        whoami: (args) => {
            const base = [
                'Srinivasa Yadav — Flutter developer (6+ yrs) building fast, reliable mobile & web experiences.',
                'Currently Cloud Frontend Engineer @ NexTurn (Dec 2024–Present). Based in Bengaluru.',
            ];
            if (args.includes('-v') || args.includes('--verbose')) {
                base.push(
                    'Education: B.E in Information Science & Engineering.',
                    'Languages: English, Kannada, Telugu, Hindi.',
                    'Off-duty: Road cycling (Strava), photography (@jiltedsnowman), and homelab AI setups.'
                );
            }
            return base;
        },
        now: () => [
            'Shipping Flutter features, GenAI dev tooling, and Node.js/TypeScript services @ NexTurn.',
            'Outside work: endurance rides around Bengaluru, photography (@jiltedsnowman), and indie web/AI experiments.',
        ],
        focus: () => [
            'Primary obsession: smooth Flutter product experiences that feel native, fast, and maintainable.',
            'Priorities: frame budget, clean state management (Bloc/Provider/GetX), and zero-drama shipping.',
        ],
        stack: () => [
            'Flutter · Dart · Firebase · TypeScript/Node.js · Python · PostgreSQL · Cloudflare Workers · WebGL/Three.js · Offline AI · CI/CD.',
            'Plus performance profiling, native bindings, and automated release pipelines.',
        ],
        uses: () => [
            'Daily lane: Flutter + Dart for apps, Firebase & Cloudflare Workers for serverless backends, TypeScript/Node.js + Python for tooling.',
            'Also building Three.js worlds, WASM video utilities, and homelab services on Ubuntu.',
        ],
        experience: () => [
            'NexTurn — Cloud Frontend Engineer (Dec 2024–Present)',
            'ChefKart — Software Engineer (May 2023–Dec 2024)',
            'A.P. Moller - Maersk — Associate Software Engineer (Jul 2022–Jan 2023)',
            '1985 Web Solutions — Software Engineer (Sep 2020–Feb 2022)',
            'ISRO — Onboard Software Development Group (Jan 2020–Apr 2020)',
            'Tip: run `cat experience.log` for measurable impact numbers.',
        ],
        ships: async (args) => {
            const projects = await loadProjects();
            const filter = args.trim().toLowerCase();
            if (filter === 'all' || ['mobile', 'web', 'ai', 'ai-systems', 'tools', 'tools-iot'].includes(filter)) {
                const catMap = { ai: 'ai-systems', tools: 'tools-iot' };
                const targetCat = catMap[filter] || filter;
                const selected = filter === 'all' ? projects : projects.filter((p) => p.category === targetCat);
                return {
                    __terminalCard: {
                        heading: filter === 'all' ? `All ${selected.length} shipped projects` : `${targetCat} (${selected.length})`,
                        rows: selected.map((p) => {
                            const link = p.links?.primary || p.links?.live || p.links?.repo || '';
                            const tail = link ? `${p.summary} ${link}` : p.summary;
                            return { label: `${p.title} [${p.id}]`, value: tail };
                        }),
                    },
                };
            }

            const featured = projects.filter((p) => p.featured).slice(0, 6);
            const left = featured.filter((p) => p.category === 'web' || p.category === 'tools-iot');
            const right = featured.filter((p) => p.category === 'mobile' || p.category === 'ai-systems');
            const toRows = (list) => list.map((p) => ({
                label: p.title,
                value: p.links?.primary || p.links?.live || p.links?.repo || p.summary.split('.')[0],
            }));
            return {
                __terminalCards: [
                    { heading: 'Web & Tools', rows: toRows(left) },
                    { heading: 'Mobile & AI', rows: toRows(right) },
                ],
                footer: `Showing 6 featured builds — run \`ships all\` for all ${projects.length}, or \`cat <slug>\` / \`open <slug>\`.`,
            };
        },
        grep: async (args) => {
            const query = args.trim().toLowerCase();
            if (!query) return ['Usage: `grep <keyword>` (e.g. `grep wasm`, `grep flutter`, `grep three`).'];
            const projects = await loadProjects();
            const hits = projects.filter((p) => (
                `${p.id} ${p.title} ${p.category} ${p.summary} ${(p.tags || []).join(' ')}`
                    .toLowerCase()
                    .includes(query)
            ));
            if (!hits.length) return [`No projects matched "${args.trim()}". Try \`ships all\`.`];
            return [
                `Found ${hits.length} match${hits.length === 1 ? '' : 'es'} for "${args.trim()}":`,
                ...hits.map((p) => `[${p.id}] ${p.title} (${p.category}) — ${p.links?.primary || p.links?.repo || 'no external URL'}`),
            ];
        },
        ls: async (args) => {
            const parts = args.trim().toLowerCase().split(/\s+/).filter(Boolean);
            const showHidden = parts.includes('-a') || parts.includes('-la') || parts.includes('-al');
            const dir = parts.find((p) => !p.startsWith('-')) || '';
            if (dir === 'projects' || dir === 'projects/') {
                const projects = await loadProjects();
                return [
                    `projects/ (${projects.length} items — run \`cat <slug>\` or \`open <slug>\`):`,
                    projects.map((p) => p.id).join('  '),
                ];
            }
            if (dir === 'thoughts' || dir === 'thoughts/') {
                return ['thoughts/: substack-featured.json  x-posts.json  (run `thoughts` or `x`)'];
            }
            const base = ['about.txt', 'beyond-code.json', 'experience.log', 'projects/', 'resume.pdf', 'socials.json', 'thoughts/'];
            if (showHidden) base.unshift('.motd', '.secret');
            return [base.join('  ')];
        },
        cat: async (args) => {
            const target = args.trim();
            if (!target) return ['Usage: `cat <filename>` (e.g. `cat about.txt`, `cat .secret`, `cat bitebook`).'];
            const lower = target.toLowerCase();
            if (virtualFiles[lower]) {
                return virtualFiles[lower]();
            }
            const projects = await loadProjects();
            const project = findProjectByQuery(projects, target);
            if (project) {
                const lines = [
                    `${project.title} [${project.id}] (${project.category})`,
                    project.summary,
                    `Tags: ${(project.tags || []).join(' · ') || 'none'}`,
                ];
                if (project.links?.live) lines.push(`Live: ${project.links.live}`);
                if (project.links?.repo) lines.push(`Repo: ${project.links.repo}`);
                if (project.links?.article) lines.push(`Article: ${project.links.article}`);
                if (!project.links?.live && !project.links?.repo && project.links?.primary) {
                    lines.push(`Link: ${project.links.primary}`);
                }
                return lines;
            }
            return [`cat: ${target}: No such file or project. Try \`ls\` or \`ls projects\`.`];
        },
        open: async (args) => {
            const target = args.trim().toLowerCase();
            if (!target) {
                return ['Usage: `open <target>` (e.g. `open github`, `open bitebook`, `open resume`, `open contact`).'];
            }
            const directMap = {
                github: ['https://github.com/srinivasa-dev', 'GitHub'],
                linkedin: ['https://linkedin.com/in/srinivasa-yadav', 'LinkedIn'],
                substack: ['https://sriyadav.substack.com/t/tech', 'Substack'],
                unsplash: ['https://unsplash.com/@jiltedsnowman', 'Unsplash'],
                resume: ['https://srinivasa.dev/srinivasa-resume.pdf', 'Resume PDF'],
                projects: ['/projects', 'Projects archive'],
                home: ['/', 'Home'],
                about: ['#about', 'About Me'],
                skills: ['#skills', 'Core Skills'],
                experience: ['#experience', 'Experience'],
                thoughts: ['#latest-thoughts', 'Latest Thoughts'],
                beyond: ['#beyond-code', 'Beyond Code'],
                contact: ['#contact', 'Contact'],
            };
            if (directMap[target]) {
                return openUrlSafely(directMap[target][0], directMap[target][1]);
            }
            const projects = await loadProjects();
            const proj = findProjectByQuery(projects, target);
            if (proj) {
                const url = proj.links?.primary || proj.links?.live || proj.links?.repo;
                if (!url) return [`${proj.title} is a private/offline build with no external URL. Run \`cat ${proj.id}\`.`];
                return openUrlSafely(url, proj.title);
            }
            return [`Unknown open target "${target}". Try \`open github\`, \`open bitebook\`, or \`open resume\`.`];
        },
        copy: async (args) => {
            const target = args.trim().toLowerCase() || 'email';
            const copyMap = {
                email: ['hello@srinivasa.dev', 'email'],
                github: ['https://github.com/srinivasa-dev', 'GitHub URL'],
                linkedin: ['https://linkedin.com/in/srinivasa-yadav', 'LinkedIn URL'],
                substack: ['https://sriyadav.substack.com/t/tech', 'Substack URL'],
                unsplash: ['https://unsplash.com/@jiltedsnowman', 'Unsplash URL'],
                resume: ['https://srinivasa.dev/srinivasa-resume.pdf', 'Resume URL'],
                site: ['https://srinivasa.dev', 'Portfolio URL'],
            };
            const match = copyMap[target];
            if (!match) return ['Usage: `copy <email|github|linkedin|substack|unsplash|resume|site>`'];
            return copyToClipboard(match[0], match[1]);
        },
        bestat: () => [
            'Best fit: Flutter apps that need to feel sharp, fast, and production-ready instead of demo-ready.',
            'That includes UI implementation, app architecture, performance cleanup, and product-minded engineering.',
        ],
        status: () => [
            'Status: building @ NexTurn, open to meaningful collaborations & selective Flutter consulting.',
        ],
        availability: () => [
            'Open to impactful Flutter builds, performance passes, and rapid prototypes.',
            'Time zone: IST (UTC+5:30). Expect quick async replies.',
        ],
        location: () => ['Bengaluru, India · IST (UTC+5:30). Comfortable working remote-first.'],
        beyond: () => [
            'Beyond Code: endurance road cycling (Strava) + street & atmospheric photography.',
            'Photos: https://unsplash.com/@jiltedsnowman',
            'Languages: English, Kannada, Telugu, Hindi (also built Daily Kannada).',
        ],
        photo: () => [
            'Photography gallery on Unsplash (@jiltedsnowman): https://unsplash.com/@jiltedsnowman',
            'Also visible in the #beyond-code mosaic (`open beyond`).',
        ],
        cycling: () => [
            'Long rides around Bengaluru & Karnataka logged on Strava, plus Strava AI Worker generating ride titles!',
            'See `#beyond-code` or run `cat strava-ai-worker`.',
        ],
        languages: () => ['Fluent in English, Kannada, Telugu, and Hindi.'],
        socials: () => [
            'Website: https://srinivasa.dev',
            'GitHub: https://github.com/srinivasa-dev',
            'LinkedIn: https://linkedin.com/in/srinivasa-yadav',
            'Substack: https://sriyadav.substack.com/t/tech',
            'Unsplash: https://unsplash.com/@jiltedsnowman',
            'Resume: https://srinivasa.dev/srinivasa-resume.pdf',
            'Email: hello@srinivasa.dev',
        ],
        github: () => ['GitHub: https://github.com/srinivasa-dev'],
        linkedin: () => ['LinkedIn: https://linkedin.com/in/srinivasa-yadav'],
        email: () => ['mailto:hello@srinivasa.dev (or run `copy email`)'],
        resume: () => ['https://srinivasa.dev/srinivasa-resume.pdf'],
        contact: () => ['Email: hello@srinivasa.dev', 'I usually respond same day. Run `copy email` or `open contact`.'],
        thoughts: async () => {
            const data = await loadThoughts();
            if (!data) {
                return ['Substack essays: https://sriyadav.substack.com/t/tech'];
            }
            const featured = data.featuredArticle;
            const list = [];
            if (featured?.title) {
                list.push(`Featured Substack essay: ${featured.title}`);
                if (featured.excerpt) list.push(featured.excerpt);
                if (featured.url) list.push(`Read: ${featured.url}`);
            }
            if (Array.isArray(data.articles) && data.articles.length > 1) {
                data.articles.slice(1, 3).forEach((art) => {
                    if (art?.title && art?.url) list.push(`• ${art.title} — ${art.url}`);
                });
            }
            return list.length ? list : ['Substack: https://sriyadav.substack.com/t/tech'];
        },
        x: async () => {
            try {
                let response = await fetchWithTimeout('/api/x-posts', {}, 4000);
                if (!response.ok) {
                    response = await fetchWithTimeout('/assets/data/thoughts.json', { cache: 'no-store' }, 4000);
                }
                const payload = await response.json();
                const posts = Array.isArray(payload) ? payload : (Array.isArray(payload?.xPosts) ? payload.xPosts : []);
                if (!posts.length) return ['No posts found.'];
                return [
                    'Recent X posts:',
                    ...posts.slice(0, 3).map((item) => (typeof item === 'string' ? item : item?.url || '')).filter(Boolean),
                ];
            } catch {
                return ['Could not fetch X posts right now.'];
            }
        },
        ip: async () => {
            try {
                const [primaryIp, { ipv4, ipv6 }] = await Promise.all([getPublicIp(), getIpv4AndIpv6()]);
                return [
                    `Public IP: ${primaryIp}`,
                    `IPv4: ${ipv4 || 'unavailable'}`,
                    `IPv6: ${ipv6 || 'unavailable'}`,
                ];
            } catch {
                return ['Could not fetch IP right now. Check network and try again.'];
            }
        },
        ping: async () => {
            try {
                const start = performance.now();
                const response = await fetchWithTimeout(`${window.location.origin}/favicon.svg?ts=${Date.now()}`, { cache: 'no-store' }, 5000);
                if (!response.ok) throw new Error('ping failed');
                const latency = Math.round(performance.now() - start);
                return [
                    `HTTP ping to ${window.location.hostname}: ${latency} ms`,
                    'Browser note: real ICMP is sandboxed here, so this measures round-trip HTTP timing.',
                ];
            } catch {
                return ['Could not measure ping right now. Network or host did not respond.'];
            }
        },
        weather: async (args) => {
            const city = args.trim();
            if (city) {
                try {
                    const rows = await getWeatherSummaryForCity(city);
                    return { __terminalCard: { heading: 'Weather', rows } };
                } catch {
                    return [`Could not find weather for "${city}". Check spelling and try again.`];
                }
            }
            pendingTerminalPrompt = { type: 'weather-city' };
            return [
                'Enter any city worldwide for weather lookup (e.g. Tokyo, Paris, Bengaluru):',
                'Type `cancel` to exit weather prompt.',
            ];
        },
        theme: (args) => {
            const raw = args.trim().toLowerCase();
            const chosen = raw === 'mono' ? 'default' : raw;
            if (chosen) {
                if (!availableThemes.includes(chosen)) {
                    return [`Unknown theme "${raw}". Choose: mono (default), matrix, amber.`];
                }
                applyTerminalTheme(chosen);
                return [`Theme switched to ${chosen === 'default' ? 'mono' : chosen}.`];
            }
            pendingThemePrompt = true;
            return ['Choose a theme (mono, matrix, amber), or type `cancel`:'];
        },
        advice: async () => {
            try {
                const response = await fetchWithTimeout(`https://api.adviceslip.com/advice?t=${Date.now()}`, {
                    cache: 'no-store',
                    headers: { Accept: 'application/json' },
                }, 4500);
                if (!response.ok) throw new Error('advice failed');
                const advice = (await response.json())?.slip?.advice;
                if (!advice) throw new Error('advice empty');
                return [advice];
            } catch {
                return ['Advice service took a nap. Meanwhile: commit early, ship small.'];
            }
        },
        fact: async () => {
            try {
                const response = await fetchWithTimeout('https://uselessfacts.jsph.pl/api/v2/facts/random?language=en', {
                    cache: 'no-store',
                    headers: { Accept: 'application/json' },
                }, 4500);
                if (!response.ok) throw new Error('fact failed');
                const data = await response.json();
                const fact = data?.text || data?.fact;
                if (!fact) throw new Error('fact empty');
                return [fact];
            } catch {
                return ['Fact service is offline. Fact: Flutter draws pixels directly via Impeller/Skia.'];
            }
        },
        game: () => startGuessGame(),
        rps: (args) => playRps(args),
        coin: () => [`Coin flip: ${Math.random() < 0.5 ? 'Heads' : 'Tails'}!`],
        roll: (args) => rollDice(args),
        cowsay: (args) => renderCowsay(args),
        say: (args) => renderCowsay(args),
        stats: () => [
            `Session uptime: ${formatUptime()} · Commands run: ${commandsRun}`,
            `Theme: ${terminalShell?.dataset.theme || 'default'} · RPS: ${rpsScore.wins}W-${rpsScore.losses}L-${rpsScore.draws}D · Best guess: ${bestGuessScore ?? 'n/a'}`,
        ],
        time: () => [`Local time (browser): ${formatTimeString()}`],
        date: () => [`Today: ${formatDateString()}`],
        tz: () => [`Timezone (browser guess): ${Intl.DateTimeFormat().resolvedOptions().timeZone || 'Unavailable'}`],
        pwd: () => ['/home/visitor/srinivasa.dev'],
        uname: (args) => [
            args.includes('-a')
                ? 'srinivasa.dev-terminal 2.0.0 browser-wasm x86_64/arm64 Flutter-powered-spirit'
                : 'srinivasa.dev-terminal 2.0.0 frontend-browser',
        ],
        fortune: () => [terminalFortunes[Math.floor(Math.random() * terminalFortunes.length)]],
        motd: () => virtualFiles['.motd'](),
        hack: () => ['Initializing cinematic hack sequence...', 'Access denied.', 'Good. That would have been irresponsible.'],
        neofetch: () => [
            'visitor@srinivasa.dev',
            '---------------------',
            `host: ${window.location.hostname || 'srinivasa.dev'}`,
            'stack: Flutter · Dart · TypeScript · Workers · Three.js',
            `theme: ${terminalShell?.dataset.theme || 'default'}`,
            `uptime: ${formatUptime()}`,
            'coffee: brewed',
        ],
        echo: (args) => [args.trim() ? args : 'echo... echo... terminal is awake.'],
        coffee: () => ['Caffeine levels: operational.', 'Build quality improves noticeably after one more cup.'],
        sudo: () => ['[sudo] password for visitor: nice try. Permissions belong to Srinivasa.'],
        rm: (args) => (args.includes('-rf')
            ? ['Nice try. Even Crusader backups judge that command cleanly.']
            : ['Read-only portfolio shell: cannot delete files.']),
        vim: () => {
            pendingVimMode = true;
            return ['Entered vim emergency mode. (Hint: how do you exit vim? Try `:wq` or `:q!`)'];
        },
        nano: () => ['Nano? Respectable. Though this shell runs `cat <file>` for reading.'],
        joke: () => [terminalJokes[Math.floor(Math.random() * terminalJokes.length)]],
        matrix: () => ['01010011 01101110 00101110', 'Glitch level nominal. Run `theme matrix` to go full green.'],
        '42': () => ['The Answer to the Ultimate Question of Life, the Universe, and Production Releases.'],
    };

    // Aliases
    terminalCommands.projects = (args) => terminalCommands.ships(args);
    terminalCommands.search = (args) => terminalCommands.grep(args);
    terminalCommands.find = (args) => terminalCommands.grep(args);
    terminalCommands.read = (args) => terminalCommands.cat(args);
    terminalCommands.chat = (args) => terminalCommands.ask(args);
    terminalCommands.talk = (args) => terminalCommands.ask(args);
    terminalCommands.myip = () => terminalCommands.ip();
    terminalCommands.timezone = () => terminalCommands.tz();
    terminalCommands.social = () => terminalCommands.socials();
    terminalCommands.current = () => terminalCommands.now();
    terminalCommands.tools = () => terminalCommands.uses();
    terminalCommands.work = () => terminalCommands.bestat();
    terminalCommands.articles = () => terminalCommands.thoughts();
    terminalCommands.substack = () => terminalCommands.thoughts();
    terminalCommands.photography = () => terminalCommands.photo();
    terminalCommands.unsplash = () => terminalCommands.photo();
    terminalCommands.strava = () => terminalCommands.cycling();
    terminalCommands.lang = () => terminalCommands.languages();
    terminalCommands.hobbies = () => terminalCommands.beyond();
    terminalCommands.session = () => terminalCommands.stats();
    terminalCommands.flip = () => terminalCommands.coin();
    terminalCommands.dice = (args) => terminalCommands.roll(args);
    terminalCommands.vi = () => terminalCommands.vim();
    terminalCommands.hi_there = () => terminalCommands.hi();

    const getSuggestions = (prefix) => {
        const keys = Object.keys(terminalCommands).filter((k) => k !== 'hi_there');
        return keys.filter((k) => k.startsWith(prefix.toLowerCase())).slice(0, 4);
    };

    const runAsyncWithPending = (promise, pendingMsg = 'running...') => {
        const pendingLine = addTerminalLine(pendingMsg, { output: pendingMsg, variant: 'muted' });
        promise
            .then((payload) => replaceLineWithOutputs(pendingLine, payload))
            .catch(() => replaceLineWithOutputs(pendingLine, ['Command failed. Check network or try again.'], 'error'));
    };

    const handleTerminalCommand = (rawCommand) => {
        const command = rawCommand.trim();
        if (!command || !terminalScreen) return;

        commandsRun += 1;
        addTerminalLine('', { prompt: '~/srinivasa $', cmd: command });

        const lower = command.toLowerCase();
        const isEscapeCmd = ['cancel', 'clear', 'exit', 'close', 'quit'].includes(lower);

        if (pendingVimMode) {
            if ([':wq', ':q', ':q!', ':x', 'wq', 'exit', 'quit', 'cancel'].includes(lower)) {
                pendingVimMode = false;
                addTerminalLine('Exited vim cleanly. Achievement unlocked.', { output: 'Exited vim cleanly. Achievement unlocked.', variant: 'accent' });
            } else {
                addTerminalLine(`-- INSERT -- "${command}" (still stuck in vim; type \`:wq\` or \`:q!\` to escape)`, {
                    output: `-- INSERT -- "${command}" (still stuck in vim; type \`:wq\` or \`:q!\` to escape)`,
                    variant: 'muted',
                });
            }
            return;
        }

        if (activeMiniGame && lower !== 'help' && !['clear', 'exit', 'close'].includes(lower)) {
            const gameReply = handleGuessGame(command);
            if (gameReply) {
                gameReply.forEach((line) => addTerminalLine(line, { output: line }));
                return;
            }
        }

        if (pendingTerminalPrompt?.type === 'weather-city') {
            pendingTerminalPrompt = null;
            if (isEscapeCmd || lower === 'help') {
                addTerminalLine('Cancelled weather lookup.', { output: 'Cancelled weather lookup.', variant: 'muted' });
                if (lower === 'clear') terminalScreen.innerHTML = '';
                else if (['exit', 'close'].includes(lower)) closeTerminal();
                else if (lower === 'help') addTerminalHelpColumns();
                return;
            }
            runAsyncWithPending(
                getWeatherSummaryForCity(command)
                    .then((rows) => ({ __terminalCard: { heading: 'Weather', rows } }))
                    .catch(() => [`Could not find weather for "${command}". Check spelling and try again.`]),
                `looking up weather for ${command}...`
            );
            return;
        }

        if (pendingThemePrompt) {
            pendingThemePrompt = false;
            if (isEscapeCmd || lower === 'help') {
                addTerminalLine('Cancelled theme switch.', { output: 'Cancelled theme switch.', variant: 'muted' });
                if (lower === 'clear') terminalScreen.innerHTML = '';
                else if (['exit', 'close'].includes(lower)) closeTerminal();
                else if (lower === 'help') addTerminalHelpColumns();
                return;
            }
            const themeChoice = lower === 'mono' ? 'default' : lower;
            if (!availableThemes.includes(themeChoice)) {
                addTerminalLine(`Unknown theme "${lower}". Choose: mono (default), matrix, amber.`, {
                    output: `Unknown theme "${lower}". Choose: mono (default), matrix, amber.`,
                    variant: 'error',
                });
                return;
            }
            applyTerminalTheme(themeChoice);
            addTerminalLine(`Theme switched to ${themeChoice === 'default' ? 'mono' : themeChoice}.`, {
                output: `Theme switched to ${themeChoice === 'default' ? 'mono' : themeChoice}.`,
                variant: 'accent',
            });
            return;
        }

        if (lower === 'clear' || lower === 'cls') {
            terminalScreen.innerHTML = '';
            return;
        }

        if (lower === 'exit' || lower === 'close' || lower === 'quit') {
            activeMiniGame = null;
            pendingTerminalPrompt = null;
            pendingThemePrompt = false;
            pendingVimMode = false;
            closeTerminal();
            return;
        }

        const firstSpace = command.search(/\s/);
        const cmdName = (firstSpace === -1 ? command : command.slice(0, firstSpace)).toLowerCase();
        const argText = firstSpace === -1 ? '' : command.slice(firstSpace + 1).trim();

        const handler = terminalCommands[cmdName];
        if (handler) {
            const result = handler(argText);
            if (result === null && cmdName === 'help') {
                addTerminalHelpColumns();
                return;
            }
            if (result instanceof Promise) {
                runAsyncWithPending(result, 'fetching...');
                return;
            }
            renderTerminalPayload(result);
            return;
        }

        // Conversational natural-language fallback when user types multi-word prose or questions
        if (command.includes(' ') || command.endsWith('?') || qaTopics.some((t) => t.match.test(command))) {
            renderTerminalPayload({ __terminalCard: { heading: 'Srinivasa', rows: answerConversational(command) } });
            return;
        }

        const near = getSuggestions(cmdName.slice(0, 2));
        const hint = near.length ? ` Did you mean: ${near.join(', ')}?` : " Try 'help' or `ask <question>`.";
        addTerminalLine(`command not found: ${command}.${hint}`, { output: `command not found: ${command}.${hint}`, variant: 'error' });
    };

    const autocompleteInput = () => {
        if (!terminalInput) return;
        const val = terminalInput.value;
        const parts = val.split(/\s+/);
        if (parts.length <= 1) {
            const matches = Object.keys(terminalCommands)
                .concat(['clear', 'exit'])
                .filter((k) => k !== 'hi_there' && k.startsWith((parts[0] || '').toLowerCase()))
                .sort();
            if (matches.length === 1) {
                terminalInput.value = `${matches[0]} `;
            } else if (matches.length > 1) {
                addTerminalLine(matches.join('  '), { output: matches.join('  '), variant: 'muted' });
            }
            return;
        }

        const cmd = parts[0].toLowerCase();
        const partial = (parts.slice(1).join(' ') || '').toLowerCase();
        if (cmd === 'cat' || cmd === 'read' || cmd === 'open') {
            loadProjects().then((projects) => {
                const candidates = [
                    ...(cmd === 'cat' || cmd === 'read' ? Object.keys(virtualFiles) : ['github', 'linkedin', 'substack', 'unsplash', 'resume', 'projects', 'about', 'skills', 'experience', 'beyond', 'contact']),
                    ...projects.map((p) => p.id),
                ];
                const hits = candidates.filter((c) => c.toLowerCase().startsWith(partial));
                if (hits.length === 1) {
                    terminalInput.value = `${cmd} ${hits[0]}`;
                } else if (hits.length > 1) {
                    addTerminalLine(hits.join('  '), { output: hits.join('  '), variant: 'muted' });
                }
            });
        } else if (cmd === 'theme') {
            const hits = availableThemes.filter((t) => t.startsWith(partial));
            if (hits.length === 1) terminalInput.value = `theme ${hits[0]}`;
        }
    };

    const submitCurrentInput = () => {
        if (!terminalInput) return;
        const value = terminalInput.value;
        if (value.trim()) {
            terminalHistory.unshift(value);
            terminalHistoryIndex = -1;
        }
        handleTerminalCommand(value);
        terminalInput.value = '';
    };

    const openTerminal = () => {
        if (!terminalOverlay) return;
        syncTerminalViewportHeight();
        lockedScrollY = window.scrollY || window.pageYOffset || 0;
        document.body.style.top = `-${lockedScrollY}px`;
        terminalOverlay.hidden = false;
        terminalOverlay.removeAttribute('hidden');
        document.body.classList.add('terminal-mode-open');
        printTerminalIntro();
        window.requestAnimationFrame(() => terminalInput?.focus());
    };

    const closeTerminal = () => {
        if (!terminalOverlay) return;
        terminalOverlay.hidden = true;
        terminalOverlay.setAttribute('hidden', 'true');
        document.body.classList.remove('terminal-mode-open');
        document.body.style.top = '';
        window.scrollTo({ top: lockedScrollY, behavior: 'instant' });
        terminalHistoryIndex = -1;
    };

    terminalLaunchers.forEach((launcher) => launcher.addEventListener('click', openTerminal));
    terminalClose?.addEventListener('click', closeTerminal);
    terminalThemePills.forEach((pill) => {
        pill.addEventListener('click', () => {
            const theme = pill.getAttribute('data-terminal-theme') || 'default';
            applyTerminalTheme(theme);
            terminalInput?.focus();
        });
    });
    terminalRun?.addEventListener('click', () => {
        submitCurrentInput();
        terminalInput?.focus();
    });

    terminalChips.forEach((chip) => {
        chip.addEventListener('click', () => {
            const cmd = chip.getAttribute('data-terminal-chip') || '';
            const mode = chip.getAttribute('data-terminal-chip-mode') || 'run';
            if (!cmd || !terminalInput) return;
            if (mode === 'prefill') {
                terminalInput.value = `${cmd} `;
                terminalInput.focus();
                return;
            }
            terminalHistory.unshift(cmd);
            terminalHistoryIndex = -1;
            handleTerminalCommand(cmd);
        });
    });

    terminalScreen?.addEventListener('click', (event) => {
        if (event.target.closest('a, button')) return;
        const selection = window.getSelection();
        if (selection && !selection.isCollapsed) return;
        terminalInput?.focus();
    });

    terminalOverlay?.addEventListener('click', (event) => {
        if (event.target === terminalOverlay) {
            closeTerminal();
        }
    });

    restoreTerminalTheme();
    syncTerminalViewportHeight();
    window.addEventListener('resize', syncTerminalViewportHeight);
    window.visualViewport?.addEventListener('resize', syncTerminalViewportHeight);
    window.visualViewport?.addEventListener('scroll', syncTerminalViewportHeight);

    terminalInput?.addEventListener('keydown', (event) => {
        if (event.key === 'Enter') {
            event.preventDefault();
            submitCurrentInput();
        } else if (event.key === 'Tab') {
            event.preventDefault();
            autocompleteInput();
        } else if (event.key === 'ArrowUp') {
            event.preventDefault();
            if (terminalHistory.length === 0) return;
            terminalHistoryIndex = Math.min(terminalHistoryIndex + 1, terminalHistory.length - 1);
            terminalInput.value = terminalHistory[terminalHistoryIndex];
        } else if (event.key === 'ArrowDown') {
            event.preventDefault();
            if (terminalHistoryIndex <= 0) {
                terminalHistoryIndex = -1;
                terminalInput.value = '';
            } else {
                terminalHistoryIndex -= 1;
                terminalInput.value = terminalHistory[terminalHistoryIndex] || '';
            }
        } else if (event.key === 'Escape') {
            closeTerminal();
        }
    });

    window.addEventListener('keydown', (event) => {
        const isTerminalShortcut = event.ctrlKey && event.shiftKey && (event.key === 'T' || event.key === 't');
        if (isTerminalShortcut) {
            event.preventDefault();
            if (terminalOverlay?.hidden) {
                openTerminal();
            } else {
                closeTerminal();
            }
        }
    });
});
