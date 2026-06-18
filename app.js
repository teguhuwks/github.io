// === STYLING & CORE UTILITIES ===
const CANVAS_THEME = {
    bg: '#020612',
    pipeBorder: 'rgba(255, 255, 255, 0.08)',
    pipeFill: 'rgba(15, 23, 42, 0.25)',
    frontColor: '#00f0ff',
    rearColor: '#8b5cf6',
    itemBg: '#1e293b',
    itemBorder: 'rgba(255, 255, 255, 0.12)',
    textLight: '#f8fafc',
    textMuted: '#64748b'
};

// Queue Element Class for Smooth Animation
class QueueNode {
    constructor(id, value, startX, startY) {
        this.id = id;
        this.value = value;
        
        // Position variables (LERP)
        this.x = startX;
        this.y = startY;
        this.targetX = startX;
        this.targetY = startY;
        this.scale = 0.1;
        this.targetScale = 1.0;
        this.opacity = 1.0;
        this.targetOpacity = 1.0;
        
        this.width = 60;
        this.height = 60;
        this.radius = 12;
        this.glow = 0;
        this.targetGlow = 0;
    }

    update(lerpSpeed) {
        this.x += (this.targetX - this.x) * lerpSpeed;
        this.y += (this.targetY - this.y) * lerpSpeed;
        this.scale += (this.targetScale - this.scale) * lerpSpeed;
        this.opacity += (this.targetOpacity - this.opacity) * lerpSpeed;
        this.glow += (this.targetGlow - this.glow) * lerpSpeed;
    }

    draw(ctx) {
        ctx.save();
        ctx.globalAlpha = this.opacity;
        ctx.translate(this.x, this.y);
        ctx.scale(this.scale, this.scale);

        // Neon shadow glow
        ctx.shadowColor = this.glow > 0.1 ? 'rgba(0, 240, 255, ' + (0.4 * this.glow) + ')' : 'rgba(0, 0, 0, 0.3)';
        ctx.shadowBlur = this.glow > 0.1 ? 12 * this.glow : 8;
        ctx.shadowOffsetY = 4;

        // Card base
        ctx.beginPath();
        ctx.roundRect(-this.width/2, -this.height/2, this.width, this.height, this.radius);
        ctx.fillStyle = '#1e293b';
        ctx.fill();

        // Border outline
        ctx.lineWidth = 1.5;
        ctx.strokeStyle = this.glow > 0.1 ? 'rgba(0, 240, 255, 0.8)' : 'rgba(255, 255, 255, 0.12)';
        ctx.stroke();

        // Label text value
        ctx.shadowBlur = 0;
        ctx.fillStyle = CANVAS_THEME.textLight;
        ctx.font = 'bold 14px Outfit';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        
        let displayVal = String(this.value);
        if (displayVal.length > 5) {
            displayVal = displayVal.substring(0, 4) + '..';
        }
        ctx.fillText(displayVal, 0, 0);

        ctx.restore();
    }
}

// Particle class for chimes / fireworks / dequeue blasts
class Particle {
    constructor(x, y, color) {
        this.x = x;
        this.y = y;
        this.vx = (Math.random() - 0.5) * 8;
        this.vy = (Math.random() - 0.5) * 8 - 2;
        this.alpha = 1;
        this.decay = Math.random() * 0.02 + 0.015;
        this.color = color;
        this.size = Math.random() * 3 + 2;
    }

    update() {
        this.x += this.vx;
        this.y += this.vy;
        this.vy += 0.08; // gravity
        this.alpha -= this.decay;
    }

    draw(ctx) {
        ctx.save();
        ctx.globalAlpha = this.alpha;
        ctx.beginPath();
        ctx.arc(this.x, this.y, this.size, 0, Math.PI * 2);
        ctx.fillStyle = this.color;
        ctx.shadowBlur = 8;
        ctx.shadowColor = this.color;
        ctx.fill();
        ctx.restore();
    }
}

// === SOUND SYNTHESIS ENGINE (Web Audio API) ===
class SoundSynth {
    constructor() {
        this.ctx = null;
        this.muted = false;
    }

    init() {
        if (!this.ctx) {
            this.ctx = new (window.AudioContext || window.webkitAudioContext)();
        }
        if (this.ctx.state === 'suspended') {
            this.ctx.resume();
        }
    }

    playOsc(freqs, duration, type = 'sine', decay = true) {
        if (this.muted) return;
        try {
            this.init();
            const osc = this.ctx.createOscillator();
            const gain = this.ctx.createGain();
            
            osc.type = type;
            osc.connect(gain);
            gain.connect(this.ctx.destination);

            const now = this.ctx.currentTime;
            
            if (freqs.length === 1) {
                osc.frequency.setValueAtTime(freqs[0], now);
            } else {
                osc.frequency.setValueAtTime(freqs[0], now);
                osc.frequency.exponentialRampToValueAtTime(freqs[1], now + duration);
            }

            gain.gain.setValueAtTime(0.12, now);
            if (decay) {
                gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
            }

            osc.start(now);
            osc.stop(now + duration);
        } catch (e) {
            console.error("Audio Synthesis error:", e);
        }
    }

    enqueue() {
        this.playOsc([380, 760], 0.12, 'sine');
    }

    dequeue() {
        this.playOsc([520, 260], 0.18, 'triangle');
    }

    correct() {
        this.playOsc([523.25], 0.08, 'sine', false);
        setTimeout(() => {
            this.playOsc([659.25], 0.18, 'sine');
        }, 60);
    }

    incorrect() {
        this.playOsc([180, 110], 0.3, 'sawtooth');
    }

    chime() {
        this.playOsc([440, 880], 0.25, 'sine');
    }
}

const sfx = new SoundSynth();

// === WIZARD MAIN CONTROLLER ===
const App = {
    currentStep: 0,
    totalSteps: 6,
    
    // Canvas & Animation properties
    canvas: null,
    ctx: null,
    queue: [],
    particles: [],
    maxCapacity: 6,
    lerpSpeed: 0.15,
    nodeCounter: 0,
    
    // Auto presets streams
    autoInterval: null,
    isAutoMode: false,
    
    // Audio guide (TTS) properties
    isPlayingTTS: false,
    currentBlockIndex: 0,
    selectedVoice: null,
    activeStepUtterances: [],

    init() {
        // Elements bindings
        this.canvas = document.getElementById('fifoCanvas');
        this.ctx = this.canvas.getContext('2d');
        this.setupCanvasSize();
        window.addEventListener('resize', () => this.setupCanvasSize());

        this.createProgressDots();
        this.bindEvents();
        this.initTTS();
        this.initQuiz();
        this.loadStep(0);
        this.animate();
    },

    setupCanvasSize() {
        const dpr = window.devicePixelRatio || 1;
        const rect = this.canvas.getBoundingClientRect();
        this.canvas.width = rect.width * dpr;
        this.canvas.height = rect.height * dpr;
        this.ctx.scale(dpr, dpr);
        this.recalculatePositions();
    },

    createProgressDots() {
        const dotsContainer = document.getElementById('step-dots');
        dotsContainer.innerHTML = '';
        for (let i = 0; i < this.totalSteps; i++) {
            const dot = document.createElement('div');
            dot.className = 'dot' + (i === 0 ? ' active' : '');
            dot.title = `Langkah ${i + 1}`;
            dotsContainer.appendChild(dot);
        }
    },

    bindEvents() {
        // Wizard Navigation
        document.getElementById('btn-step-prev').addEventListener('click', () => this.navigateStep(-1));
        document.getElementById('btn-step-next').addEventListener('click', () => this.navigateStep(1));

        // Sound Toggle click
        document.getElementById('sfx-indicator').addEventListener('click', () => {
            sfx.muted = !sfx.muted;
            const ind = document.getElementById('sfx-indicator');
            if (sfx.muted) {
                ind.style.background = 'var(--accent-rose)';
                ind.style.boxShadow = '0 0 8px var(--accent-rose)';
                ind.title = "Klik untuk aktifkan efek suara";
            } else {
                ind.style.background = 'var(--accent-emerald)';
                ind.style.boxShadow = '0 0 8px var(--accent-emerald)';
                ind.title = "Klik untuk bisukan efek suara";
                sfx.init();
            }
        });

        // STEP 3: Sandbox Sandbox
        const sandboxInput = document.getElementById('sandbox-input');
        const triggerSandboxEnqueue = () => {
            const val = sandboxInput.value.trim();
            if (val === '') return;
            this.enqueue(val);
            sandboxInput.value = '';
            sandboxInput.focus();
        };

        document.getElementById('btn-sandbox-enqueue').addEventListener('click', triggerSandboxEnqueue);
        sandboxInput.addEventListener('keypress', (e) => {
            if (e.key === 'Enter') triggerSandboxEnqueue();
        });
        document.getElementById('btn-sandbox-dequeue').addEventListener('click', () => this.dequeue());
        document.getElementById('btn-sandbox-clear').addEventListener('click', () => {
            sfx.chime();
            this.clearQueue();
        });

        // STEP 4: Case Preset controls
        document.getElementById('btn-case-printer').addEventListener('click', () => this.runPrinterScenario());
        document.getElementById('btn-case-cpu').addEventListener('click', () => this.runCPUScenario());
        document.getElementById('btn-case-auto').addEventListener('click', () => this.toggleAutoSimulation());

        const speedSlider = document.getElementById('slider-speed-anim');
        const speedDisplay = document.getElementById('val-speed-anim');
        speedSlider.addEventListener('input', (e) => {
            const val = parseFloat(e.target.value);
            this.lerpSpeed = 0.15 / val;
            speedDisplay.innerText = val.toFixed(1) + 's';
        });
    },

    navigateStep(direction) {
        sfx.init();
        sfx.chime();
        this.loadStep(this.currentStep + direction);
    },

    loadStep(stepIdx) {
        // Stop current narration
        this.stopSpeaking();

        // Boundary checks
        if (stepIdx < 0 || stepIdx >= this.totalSteps) return;
        this.currentStep = stepIdx;

        // Update Nav button states
        document.getElementById('btn-step-prev').disabled = (this.currentStep === 0);
        
        const nextBtn = document.getElementById('btn-step-next');
        if (this.currentStep === this.totalSteps - 1) {
            nextBtn.innerText = "Selesai";
            nextBtn.style.opacity = '0.5'; // Soft disable on last step
            nextBtn.disabled = true;
        } else {
            nextBtn.innerText = "Lanjut";
            nextBtn.style.opacity = '1';
            nextBtn.disabled = false;
        }

        // Update Dots
        const dots = document.querySelectorAll('#step-dots .dot');
        dots.forEach((dot, idx) => {
            if (idx === this.currentStep) dot.classList.add('active');
            else dot.classList.remove('active');
        });

        // Update Step text display
        const steps = document.querySelectorAll('.step-content');
        steps.forEach((step, idx) => {
            if (idx === this.currentStep) step.classList.add('active');
            else step.classList.remove('active');
        });

        // Clean auto loop interval
        if (this.autoInterval) {
            clearInterval(this.autoInterval);
            this.autoInterval = null;
            this.isAutoMode = false;
            const btn = document.getElementById('btn-case-auto');
            if (btn) btn.innerText = "Mulai Aliran Aliran Data";
        }

        // Configure Right Panel according to Step
        this.setupRightPanelForStep();

        // Autoplay voice narration
        setTimeout(() => {
            this.startSpeaking();
        }, 400);
    },

    setupRightPanelForStep() {
        const badge = document.getElementById('visualizer-badge');
        const titleText = document.getElementById('visualizer-title-text');
        const videoContainer = document.getElementById('iframe-video-container');
        const iframe = document.getElementById('video-iframe');

        // Reset elements
        this.queue = [];
        this.particles = [];
        videoContainer.classList.remove('active');
        iframe.src = '';

        const width = this.canvas.width / window.devicePixelRatio;
        const height = this.canvas.height / window.devicePixelRatio;

        switch (this.currentStep) {
            case 0: // Intro FLOW
                titleText.innerText = "Ilustrasi FIFO: Aliran Pipa";
                badge.innerText = "PENGANTAR";
                this.startIntroAnimation();
                break;

            case 1: // Queue structure (Static FRONT & REAR pointers explanation)
                titleText.innerText = "Struktur Penunjuk Pointer Queue";
                badge.innerText = "STRUKTUR DATA";
                // Prepopulate 3 items
                this.nodeCounter = 3;
                this.queue = [
                    new QueueNode(1, "Data_1", width * 0.7, height / 2),
                    new QueueNode(2, "Data_2", width * 0.5, height / 2),
                    new QueueNode(3, "Data_3", width * 0.3, height / 2)
                ];
                this.recalculatePositions();
                break;

            case 2: // Interactive sandbox
                titleText.innerText = "Uji Operasi Enqueue & Dequeue";
                badge.innerText = "SANDBOX";
                // Start empty
                this.nodeCounter = 0;
                break;

            case 3: // Case Studies
                titleText.innerText = "Simulasi Sistem Nyata";
                badge.innerText = "STUDI KASUS";
                this.nodeCounter = 0;
                break;

            case 4: // Video
                titleText.innerText = "Video Struktur Antrean";
                badge.innerText = "VIDEO TUTORIAL";
                videoContainer.classList.add('active');
                // Set YouTube video URL
                iframe.src = 'https://www.youtube.com/embed/BY1IYqW8aGg?enablejsapi=1&rel=0';
                break;

            case 5: // Quiz evaluation
                titleText.innerText = "Uji Skor Pemahaman";
                badge.innerText = "KUIS FIFO";
                this.nodeCounter = 0;
                this.renderQuizQuestion();
                break;
        }
    },

    // --- STEP-SPECIFIC CANVAS LOOPS ---
    startIntroAnimation() {
        // Run a continuous, slow enqueue/dequeue flow
        this.nodeCounter = 0;
        const width = this.canvas.width / window.devicePixelRatio;
        const height = this.canvas.height / window.devicePixelRatio;

        const pushItem = () => {
            if (this.currentStep !== 0) return;
            this.nodeCounter++;
            const char = String.fromCharCode(65 + (this.nodeCounter % 15)); // A, B, C, D...
            const node = new QueueNode(this.nodeCounter, char, 40, height / 2);
            this.queue.push(node);
            this.recalculatePositions();

            // Automate dequeue after some delay
            setTimeout(() => {
                if (this.currentStep !== 0 || this.queue.length === 0) return;
                const front = this.queue.shift();
                front.targetX = width - 40;
                front.targetScale = 0.5;
                front.targetOpacity = 0.0;
                this.particles.push({
                    isNodeFade: true,
                    node: front,
                    life: 25
                });
                this.recalculatePositions();
            }, 2000);
        };

        // Seed some initial items
        pushItem();
        setTimeout(pushItem, 1000);
        
        this.autoInterval = setInterval(() => {
            pushItem();
        }, 3000);
    },

    runPrinterScenario() {
        this.queue = [];
        this.nodeCounter = 0;
        this.enqueue("Doc_1.pdf");
        setTimeout(() => this.enqueue("Resume.doc"), 700);
        setTimeout(() => this.enqueue("Foto.jpg"), 1400);
        setTimeout(() => {
            // Print first job
            if (this.currentStep === 3) this.dequeue();
        }, 2500);
    },

    runCPUScenario() {
        this.queue = [];
        this.nodeCounter = 0;
        this.enqueue("Tugas_A");
        setTimeout(() => this.enqueue("Tugas_B"), 600);
        setTimeout(() => this.enqueue("Tugas_C"), 1200);
        setTimeout(() => this.enqueue("Tugas_D"), 1800);
        setTimeout(() => {
            if (this.currentStep === 3) this.dequeue();
        }, 2800);
    },

    toggleAutoSimulation() {
        const btn = document.getElementById('btn-case-auto');
        if (this.isAutoMode) {
            clearInterval(this.autoInterval);
            this.autoInterval = null;
            this.isAutoMode = false;
            btn.innerText = "Mulai Aliran Aliran Data";
            btn.classList.remove('btn-cyan');
        } else {
            this.isAutoMode = true;
            btn.innerText = "Hentikan Aliran";
            btn.classList.add('btn-cyan');
            
            const list = ["X", "Y", "Z", "9", "5", "⚡", "🔮", "🔥"];
            this.autoInterval = setInterval(() => {
                if (Math.random() > 0.45 && this.queue.length < this.maxCapacity) {
                    const item = list[Math.floor(Math.random() * list.length)];
                    this.enqueue(item);
                } else if (this.queue.length > 0) {
                    this.dequeue();
                }
            }, 1800);
        }
    },

    enqueue(val) {
        if (this.queue.length >= this.maxCapacity) {
            sfx.incorrect();
            const wrapper = document.querySelector('.visualizer-card');
            wrapper.style.animation = 'shake 0.4s ease-in-out';
            setTimeout(() => wrapper.style.animation = '', 450);
            return;
        }

        sfx.enqueue();
        this.nodeCounter++;
        const height = this.canvas.height / window.devicePixelRatio;
        const node = new QueueNode(this.nodeCounter, val, 40, height / 2);
        this.queue.push(node);
        this.recalculatePositions();
    },

    dequeue() {
        if (this.queue.length === 0) {
            sfx.incorrect();
            return;
        }

        sfx.dequeue();
        const front = this.queue.shift();
        
        const width = this.canvas.width / window.devicePixelRatio;
        front.targetX = width - 40;
        front.targetScale = 0.5;
        front.targetOpacity = 0.0;
        front.targetGlow = 1.2;

        this.particles.push({
            isNodeFade: true,
            node: front,
            life: 30
        });

        // Particles splash
        for (let i = 0; i < 12; i++) {
            this.particles.push(new Particle(front.x + 25, front.y, 'rgba(0, 240, 255, 0.75)'));
        }

        this.recalculatePositions();
    },

    clearQueue() {
        this.queue = [];
        this.particles = [];
        this.recalculatePositions();
    },

    recalculatePositions() {
        const w = this.canvas.width / window.devicePixelRatio;
        const h = this.canvas.height / window.devicePixelRatio;
        if (!w || !h) return;

        const spacing = 75;
        const queueWidth = (this.maxCapacity - 1) * spacing;
        const startX = (w - queueWidth) / 2;

        this.queue.forEach((node, index) => {
            // Entrance is left, exit is right.
            // Index 0 (Front) is placed rightmost in the queue slots
            const visualIdx = this.maxCapacity - 1 - index;
            node.targetX = startX + (visualIdx * spacing);
            node.targetY = h / 2;
            node.targetGlow = (index === 0 && this.currentStep > 0) ? 1.0 : 0.0;
        });
    },

    // --- ANIMATION CORE RENDER ---
    animate() {
        requestAnimationFrame(() => this.animate());

        const w = this.canvas.width / window.devicePixelRatio;
        const h = this.canvas.height / window.devicePixelRatio;
        const ctx = this.ctx;

        ctx.clearRect(0, 0, w, h);

        if (this.currentStep === 4) return; // Video step has no canvas drawings

        // Pipelines boundaries background
        this.drawPipes(ctx, w, h);

        // Nodes updates
        this.queue.forEach(node => {
            node.update(this.lerpSpeed);
            node.draw(ctx);
        });

        // Dynamic pointer tags (step > 0)
        this.drawLabels(ctx, w, h);

        // Fades & Fireworks
        for (let i = this.particles.length - 1; i >= 0; i--) {
            const p = this.particles[i];
            if (p.isNodeFade) {
                p.node.update(this.lerpSpeed);
                p.node.draw(ctx);
                p.life--;
                if (p.life <= 0) this.particles.splice(i, 1);
            } else {
                p.update();
                p.draw(ctx);
                if (p.alpha <= 0) this.particles.splice(i, 1);
            }
        }
    },

    drawPipes(ctx, w, h) {
        ctx.save();
        
        // Input tube (left)
        ctx.strokeStyle = 'rgba(0, 240, 255, 0.2)';
        ctx.lineWidth = 2;
        ctx.setLineDash([5, 5]);
        ctx.beginPath();
        ctx.moveTo(10, h/2 - 40);
        ctx.lineTo(75, h/2 - 40);
        ctx.moveTo(10, h/2 + 40);
        ctx.lineTo(75, h/2 + 40);
        ctx.stroke();

        ctx.fillStyle = 'rgba(0, 240, 255, 0.02)';
        ctx.fillRect(10, h/2 - 40, 65, 80);

        ctx.fillStyle = 'rgba(0, 240, 255, 0.4)';
        ctx.font = '9px JetBrains Mono';
        ctx.fillText("MASUK (IN)", 40, h/2 - 48);

        // Main Queue slots container
        const spacing = 75;
        const totalWidth = this.maxCapacity * spacing;
        const startX = (w - (this.maxCapacity - 1) * spacing) / 2 - 38;

        ctx.fillStyle = 'rgba(15, 23, 42, 0.4)';
        ctx.strokeStyle = CANVAS_THEME.pipeBorder;
        ctx.setLineDash([]);
        ctx.beginPath();
        ctx.roundRect(startX, h/2 - 35, totalWidth, 70, 14);
        ctx.fill();
        ctx.stroke();

        // Slot divisions
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.05)';
        ctx.setLineDash([3, 3]);
        for (let i = 1; i < this.maxCapacity; i++) {
            ctx.beginPath();
            ctx.moveTo(startX + i * spacing, h/2 - 35);
            ctx.lineTo(startX + i * spacing, h/2 + 35);
            ctx.stroke();
        }

        // Output tube (right)
        ctx.strokeStyle = 'rgba(139, 92, 246, 0.2)';
        ctx.lineWidth = 2;
        ctx.setLineDash([5, 5]);
        ctx.beginPath();
        ctx.moveTo(w - 75, h/2 - 40);
        ctx.lineTo(w - 10, h/2 - 40);
        ctx.moveTo(w - 75, h/2 + 40);
        ctx.lineTo(w - 10, h/2 + 40);
        ctx.stroke();

        ctx.fillStyle = 'rgba(139, 92, 246, 0.02)';
        ctx.fillRect(w - 75, h/2 - 40, 65, 80);

        ctx.fillStyle = 'rgba(139, 92, 246, 0.4)';
        ctx.font = '9px JetBrains Mono';
        ctx.fillText("KELUAR (OUT)", w - 48, h/2 - 48);

        ctx.restore();
    },

    drawLabels(ctx, w, h) {
        if (this.currentStep === 0 || this.queue.length === 0) return;

        ctx.save();

        // Front pointer: point to index 0 (rightmost)
        const front = this.queue[0];
        if (front) {
            ctx.fillStyle = CANVAS_THEME.frontColor;
            ctx.strokeStyle = CANVAS_THEME.frontColor;
            ctx.shadowColor = CANVAS_THEME.frontColor;
            ctx.shadowBlur = 8;

            const ax = front.x;
            const ay = front.y - 42;

            ctx.beginPath();
            ctx.moveTo(ax, ay);
            ctx.lineTo(ax, ay + 10);
            ctx.stroke();

            ctx.beginPath();
            ctx.moveTo(ax - 3, ay + 7);
            ctx.lineTo(ax, ay + 10);
            ctx.lineTo(ax + 3, ay + 7);
            ctx.fill();

            ctx.shadowBlur = 0;
            ctx.font = 'bold 11px Outfit';
            ctx.textAlign = 'center';
            ctx.fillText("FRONT", ax, ay - 6);
        }

        // Rear pointer: point to last index (leftmost)
        const rear = this.queue[this.queue.length - 1];
        if (rear) {
            ctx.fillStyle = CANVAS_THEME.rearColor;
            ctx.strokeStyle = CANVAS_THEME.rearColor;
            ctx.shadowColor = CANVAS_THEME.rearColor;
            ctx.shadowBlur = 8;

            const ax = rear.x;
            const ay = rear.y + 42;

            ctx.beginPath();
            ctx.moveTo(ax, ay);
            ctx.lineTo(ax, ay - 10);
            ctx.stroke();

            ctx.beginPath();
            ctx.moveTo(ax - 3, ay - 7);
            ctx.lineTo(ax, ay - 10);
            ctx.lineTo(ax + 3, ay - 7);
            ctx.fill();

            ctx.shadowBlur = 0;
            ctx.font = 'bold 11px Outfit';
            ctx.textAlign = 'center';
            ctx.fillText("REAR", ax, ay + 16);
        }

        ctx.restore();
    },

    // === INTERACTIVE NARRATION (SpeechSynthesis API) ===
    initTTS() {
        const playBtn = document.getElementById('btn-play-tts');
        const pauseBtn = document.getElementById('btn-pause-tts');
        const stopBtn = document.getElementById('btn-stop-tts');
        const speedSel = document.getElementById('tts-speed');
        const badge = document.getElementById('sfx-indicator');

        // Check Speech Support
        if (!('speechSynthesis' in window)) {
            document.getElementById('audio-guide-status').innerText = "TTS Tidak Didukung";
            playBtn.disabled = true;
            return;
        }

        const loadVoice = () => {
            const voices = window.speechSynthesis.getVoices();
            // Filter Indonesian voices
            const idVoices = voices.filter(v => v.lang.includes('id') || v.lang.includes('ID') || v.lang.toLowerCase().startsWith('id'));
            
            if (idVoices.length > 0) {
                // Score them to prioritize natural/smooth voices
                idVoices.sort((a, b) => {
                    const getScore = (voice) => {
                        const name = voice.name.toLowerCase();
                        if (name.includes('natural') || name.includes('online') || name.includes('gadis') || name.includes('ardi')) {
                            return 3; // Best Quality (Azure Neural Voices in Microsoft Edge)
                        }
                        if (name.includes('google')) {
                            return 2; // High Quality (Google wave-synthesized voices in Chrome)
                        }
                        return 1; // Standard Offline Local Voice
                    };
                    return getScore(b) - getScore(a);
                });
                
                this.selectedVoice = idVoices[0];
                
                // Extract a clean name for UI
                let displayName = this.selectedVoice.name;
                if (displayName.toLowerCase().includes('gadis')) displayName = "Gadis (Edge)";
                else if (displayName.toLowerCase().includes('ardi')) displayName = "Ardi (Edge)";
                else if (displayName.toLowerCase().includes('google')) displayName = "Google (Chrome)";
                else displayName = "Default Lokal";
                
                document.getElementById('audio-guide-title').innerText = "Suara: " + displayName;
            } else {
                // Fallback to default browser choice
                this.selectedVoice = null;
                document.getElementById('audio-guide-title').innerText = "Suara: Sistem Default";
            }
        };

        loadVoice();
        window.speechSynthesis.onvoiceschanged = loadVoice;

        playBtn.addEventListener('click', () => {
            sfx.init();
            if (window.speechSynthesis.paused) {
                window.speechSynthesis.resume();
                this.isPlayingTTS = true;
                playBtn.style.display = 'none';
                pauseBtn.style.display = 'inline-flex';
                document.getElementById('audio-icon-btn').classList.add('speaking');
            } else {
                this.startSpeaking();
            }
        });

        pauseBtn.addEventListener('click', () => {
            window.speechSynthesis.pause();
            this.isPlayingTTS = false;
            playBtn.style.display = 'inline-flex';
            pauseBtn.style.display = 'none';
            document.getElementById('audio-icon-btn').classList.remove('speaking');
        });

        stopBtn.addEventListener('click', () => this.stopSpeaking());
    },

    startSpeaking() {
        window.speechSynthesis.cancel(); // safety purge
        this.isPlayingTTS = true;
        
        const playBtn = document.getElementById('btn-play-tts');
        const pauseBtn = document.getElementById('btn-pause-tts');
        const speaker = document.getElementById('audio-icon-btn');
        const status = document.getElementById('audio-guide-status');
        const speedSel = document.getElementById('tts-speed');

        playBtn.style.display = 'none';
        pauseBtn.style.display = 'inline-flex';
        speaker.classList.add('speaking');

        // Extract paragraphs in active step
        const activeStepEl = document.querySelector('.step-content.active');
        if (!activeStepEl) return;

        const blocks = Array.from(activeStepEl.querySelectorAll('h2, p, .highlight-box'));
        if (blocks.length === 0) return;

        this.currentBlockIndex = 0;

        const highlightBlock = (idx) => {
            blocks.forEach((el, bidx) => {
                if (bidx === idx) {
                    el.style.background = 'rgba(139, 92, 246, 0.06)';
                    el.style.borderLeft = '3px solid var(--secondary-purple)';
                    el.style.paddingLeft = '8px';
                    el.style.transition = 'all 0.3s ease';
                    el.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
                } else {
                    el.style.background = 'transparent';
                    el.style.borderLeft = 'none';
                    el.style.paddingLeft = '0';
                }
            });
        };

        const speakBlock = () => {
            if (!this.isPlayingTTS || this.currentBlockIndex >= blocks.length) {
                this.stopSpeaking();
                return;
            }

            highlightBlock(this.currentBlockIndex);
            
            const currentBlock = blocks[this.currentBlockIndex];
            const text = currentBlock.innerText;
            status.innerText = `Membaca paragraf ${this.currentBlockIndex + 1}/${blocks.length}`;

            const utterance = new SpeechSynthesisUtterance(text);
            if (this.selectedVoice) utterance.voice = this.selectedVoice;
            utterance.lang = 'id-ID';
            utterance.rate = parseFloat(speedSel.value);

            utterance.onend = () => {
                this.currentBlockIndex++;
                speakBlock();
            };

            utterance.onerror = (e) => {
                console.error("Speech error", e);
                this.stopSpeaking();
            };

            window.speechSynthesis.speak(utterance);
        };

        speakBlock();
    },

    stopSpeaking() {
        window.speechSynthesis.cancel();
        this.isPlayingTTS = false;
        
        const playBtn = document.getElementById('btn-play-tts');
        const pauseBtn = document.getElementById('btn-pause-tts');
        const speaker = document.getElementById('audio-icon-btn');
        const status = document.getElementById('audio-guide-status');

        if (playBtn) playBtn.style.display = 'inline-flex';
        if (pauseBtn) pauseBtn.style.display = 'none';
        if (speaker) speaker.classList.remove('speaking');
        if (status) status.innerText = "Narasi dihentikan";

        // Remove highlights
        const blocks = document.querySelectorAll('.step-content h2, .step-content p, .step-content .highlight-box');
        blocks.forEach(el => {
            el.style.background = 'transparent';
            el.style.borderLeft = 'none';
            el.style.paddingLeft = '0';
        });
    },

    // === GAMIFIED QUIZ ENGINE ===
    quizQuestions: [
        {
            text: "1. Jika Anda melakukan operasi Enqueue berturut-turut untuk data A, B, lalu C. Manakah elemen terdepan (Front) yang keluar pertama saat Dequeue?",
            options: ["A", "B", "C", "Semua bersamaan"],
            correct: 0,
            tip: "FIFO mengutamakan elemen pertama masuk (First-In) untuk dikeluarkan pertama (First-Out)."
        },
        {
            text: "2. Ketika antrean kosong menerima elemen baru, ke mana pointer Front dan Rear menunjuk?",
            options: [
                "Hanya Rear yang bergeser",
                "Hanya Front yang bergeser",
                "Keduanya menunjuk ke elemen tersebut",
                "Keduanya tetap NULL"
            ],
            correct: 2,
            tip: "Pada elemen pertama, ia bertindak sebagai bagian awal sekaligus akhir, sehingga Front dan Rear bersekutu menunjuknya."
        },
        {
            text: "3. Manakah kasus di bawah ini yang TIDAK menerapkan prinsip FIFO?",
            options: [
                "Antrean tugas cetak printer",
                "Tombol Undo teks editor",
                "Antrean loket pembelian tiket",
                "Penjadwalan CPU FCFS"
            ],
            correct: 1,
            tip: "Undo menggunakan struktur data Stack (LIFO - Last In First Out), mengembalikan ketikan paling akhir terlebih dahulu."
        }
    ],
    quizIndex: 0,
    score: 0,
    quizAnswered: false,

    initQuiz() {
        document.getElementById('btn-quiz-next').addEventListener('click', () => {
            this.quizIndex++;
            this.renderQuizQuestion();
        });

        document.getElementById('btn-quiz-restart').addEventListener('click', () => {
            this.quizIndex = 0;
            this.score = 0;
            this.renderQuizQuestion();
        });
    },

    renderQuizQuestion() {
        this.quizAnswered = false;
        
        const qText = document.getElementById('quiz-txt-question');
        const optionsContainer = document.getElementById('quiz-options-container');
        const feedbackBox = document.getElementById('quiz-feedback-box');
        const nextBtn = document.getElementById('btn-quiz-next');
        const restartBtn = document.getElementById('btn-quiz-restart');
        
        const labelProgress = document.getElementById('quiz-lbl-progress');
        const labelScore = document.getElementById('quiz-lbl-score');

        nextBtn.style.display = 'none';
        restartBtn.style.display = 'none';
        feedbackBox.classList.remove('show');
        feedbackBox.className = 'quiz-feedback';

        const total = this.quizQuestions.length;
        labelScore.innerText = `Skor: ${this.score}`;

        if (this.quizIndex >= total) {
            // Scoreboard slide
            labelProgress.innerText = "Hasil Kuis";
            this.renderQuizScoreboard();
            return;
        }

        labelProgress.innerText = `Soal ${this.quizIndex + 1}/${total}`;

        const question = this.quizQuestions[this.quizIndex];
        qText.innerText = question.text;
        optionsContainer.innerHTML = '';

        question.options.forEach((opt, idx) => {
            const btn = document.createElement('button');
            btn.className = 'quiz-opt-btn';
            btn.innerHTML = `<span>${opt}</span>`;
            btn.addEventListener('click', () => this.gradeQuizAnswer(idx, btn));
            optionsContainer.appendChild(btn);
        });
    },

    gradeQuizAnswer(selectedIdx, btnElement) {
        if (this.quizAnswered) return;
        this.quizAnswered = true;
        sfx.init();

        const question = this.quizQuestions[this.quizIndex];
        const buttons = document.querySelectorAll('.quiz-opt-btn');
        const feedbackBox = document.getElementById('quiz-feedback-box');
        const nextBtn = document.getElementById('btn-quiz-next');

        // Disable options
        buttons.forEach(btn => btn.classList.add('disabled'));

        if (selectedIdx === question.correct) {
            btnElement.classList.add('selected-correct');
            feedbackBox.innerText = "Benar! " + question.tip;
            feedbackBox.classList.add('show', 'correct');
            this.score++;
            sfx.correct();
            this.fireworksBlast(1);
        } else {
            btnElement.classList.add('selected-incorrect');
            buttons[question.correct].classList.add('reveal-correct');
            feedbackBox.innerText = "Kurang Tepat. " + question.tip;
            feedbackBox.classList.add('show', 'incorrect');
            sfx.incorrect();
        }

        nextBtn.style.display = 'inline-flex';
    },

    renderQuizScoreboard() {
        const qText = document.getElementById('quiz-txt-question');
        const optionsContainer = document.getElementById('quiz-options-container');
        const restartBtn = document.getElementById('btn-quiz-restart');

        qText.innerText = "Skor Akhir Evaluasi";
        const total = this.quizQuestions.length;
        const pct = Math.round((this.score / total) * 100);

        let comment = "Ayo belajar lagi!";
        if (pct === 100) {
            comment = "Keren! Jawaban Anda Benar Semua!";
            this.fireworksBlast(3);
        } else if (pct >= 60) {
            comment = "Kerja bagus! Anda sudah paham konsep dasar.";
        }

        optionsContainer.innerHTML = `
            <div class="score-panel">
                <div class="score-ring">
                    <span class="score-val">${this.score}</span>
                    <span class="score-max">/ ${total}</span>
                </div>
                <h4 style="font-size:15px; margin-bottom:4px; color:var(--text-light);">${comment}</h4>
                <p style="font-size:12px; color:var(--text-muted);">Tingkat Keberhasilan: ${pct}%</p>
            </div>
        `;

        restartBtn.style.display = 'inline-flex';
    },

    fireworksBlast(times = 1) {
        const w = this.canvas.width / window.devicePixelRatio;
        const h = this.canvas.height / window.devicePixelRatio;
        const palette = ['#00f0ff', '#8b5cf6', '#10b981', '#fbbf24', '#f43f5e'];

        for (let t = 0; t < times; t++) {
            setTimeout(() => {
                const sx = Math.random() * (w - 160) + 80;
                const sy = Math.random() * (h - 140) + 70;
                const c = palette[Math.floor(Math.random() * palette.length)];
                
                for (let i = 0; i < 25; i++) {
                    this.particles.push(new Particle(sx, sy, c));
                }
            }, t * 250);
        }
    }
};

// Start application
window.addEventListener('DOMContentLoaded', () => {
    App.init();
});
