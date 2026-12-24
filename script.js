/* ==========================================================================
1. EFEITO 3D ORGÂNICO DE FUNDO (FITAS DE CERA SEDOSAS + PÉTALAS BOTÂNICAS)
   ========================================================================== */
const canvas = document.getElementById('bg-canvas');
const scene = new THREE.Scene();

const camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.1, 1000);
camera.position.z = 32;

const renderer = new THREE.WebGLRenderer({ canvas: canvas, alpha: true, antialias: true });
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));

// Grupo principal que reage suavemente ao mouse e ao scroll
const mainGroup = new THREE.Group();
scene.add(mainGroup);

// --- A. FITAS FLUIDAS (TEXTURA SEDOSA DE CERA E ESFOLIAÇÃO) ---
const ribbons = [];
const ribbonConfigs = [
    { color: 0x5f7356, opacity: 0.16, yOffset: 6,  zOffset: -4, amp: 3.2, freq: 0.14, speed: 0.7 },  // Verde Oliva suave
    { color: 0xa86c68, opacity: 0.18, yOffset: -3, zOffset: -2, amp: 2.8, freq: 0.16, speed: 0.55 }, // Rosa Terracota da logo
    { color: 0xd8b4a6, opacity: 0.24, yOffset: -11, zOffset: -6, amp: 3.5, freq: 0.12, speed: 0.45 } // Rosé creme acetinado
];

ribbonConfigs.forEach((cfg) => {
    // Plano alongado com alta subdivisão horizontal para ondular como seda líquida
    const geometry = new THREE.PlaneGeometry(85, 5.5, 90, 1);
    const material = new THREE.MeshPhysicalMaterial({
        color: cfg.color,
        roughness: 0.35,
        metalness: 0.05,
        clearcoat: 0.6,        // Brilho acetinado suave (lembra cera hidratante)
        clearcoatRoughness: 0.3,
        transparent: true,
        opacity: cfg.opacity,
        side: THREE.DoubleSide
    });

    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(0, cfg.yOffset, cfg.zOffset);
    mesh.rotation.z = -0.12; // Leve inclinação diagonal elegante

    // Guarda as posições originais dos vértices para animar a onda
    const posAttr = geometry.attributes.position;
    const baseZ = new Float32Array(posAttr.count);
    const baseY = new Float32Array(posAttr.count);
    for (let i = 0; i < posAttr.count; i++) {
        baseY[i] = posAttr.getY(i);
        baseZ[i] = posAttr.getZ(i);
    }

    mainGroup.add(mesh);
    ribbons.push({ mesh, geometry, baseY, baseZ, cfg });
});

// --- B. PÉTALAS BOTÂNICAS FLUTUANTES (REMETE ÀS FLORES DA LOGO) ---
const petalShape = new THREE.Shape();
petalShape.moveTo(0, 0);
petalShape.bezierCurveTo(0.45, 0.45, 0.55, 1.3, 0, 1.8);
petalShape.bezierCurveTo(-0.55, 1.3, -0.45, 0.45, 0, 0);

const petalGeometry = new THREE.ShapeGeometry(petalShape, 12);
const petalMaterials = [
    new THREE.MeshStandardMaterial({ color: 0xa86c68, roughness: 0.5, transparent: true, opacity: 0.28, side: THREE.DoubleSide }),
    new THREE.MeshStandardMaterial({ color: 0x5f7356, roughness: 0.5, transparent: true, opacity: 0.22, side: THREE.DoubleSide })
];

const petals = [];
for (let i = 0; i < 22; i++) {
    const mat = petalMaterials[i % 2];
    const petal = new THREE.Mesh(petalGeometry, mat);

    petal.position.x = (Math.random() - 0.5) * 65;
    petal.position.y = (Math.random() - 0.5) * 45;
    petal.position.z = (Math.random() - 0.5) * 20;

    const scale = Math.random() * 0.7 + 0.45;
    petal.scale.set(scale, scale, scale);
    petal.rotation.set(Math.random() * Math.PI, Math.random() * Math.PI, Math.random() * Math.PI);

    mainGroup.add(petal);
    petals.push({
        mesh: petal,
        fallSpeed: Math.random() * 0.015 + 0.008,
        swaySpeed: Math.random() * 0.8 + 0.4,
        swayAmp: Math.random() * 0.015 + 0.005,
        rotSpeedX: (Math.random() - 0.5) * 0.008,
        rotSpeedY: (Math.random() - 0.5) * 0.01,
        phase: Math.random() * Math.PI * 2
    });
}

// --- C. ILUMINAÇÃO SUAVE DE SPA ---
const ambientLight = new THREE.AmbientLight(0xfaeee7, 1.1);
scene.add(ambientLight);

const directionalLight = new THREE.DirectionalLight(0xfff5ee, 1.0);
directionalLight.position.set(10, 20, 25);
scene.add(directionalLight);

const warmRimLight = new THREE.PointLight(0xe8bfb8, 0.9);
warmRimLight.position.set(-18, -10, 15);
scene.add(warmRimLight);

// --- D. INTERAÇÃO SUAVE COM MOUSE E SCROLL ---
let mouseX = 0;
let mouseY = 0;
let currentScrollY = window.scrollY;

window.addEventListener('mousemove', (event) => {
    mouseX = (event.clientX / window.innerWidth) * 2 - 1;
    mouseY = -(event.clientY / window.innerHeight) * 2 + 1;
}, { passive: true });

window.addEventListener('scroll', () => {
    currentScrollY = window.scrollY;
}, { passive: true });

window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
});

const clock = new THREE.Clock();

function animate3D() {
    requestAnimationFrame(animate3D);
    const t = clock.getElapsedTime();

    // 1. Ondulação contínua das fitas sedosas (reage também ao mouse)
    ribbons.forEach((item, idx) => {
        const posAttr = item.geometry.attributes.position;
        const { amp, freq, speed } = item.cfg;

        for (let i = 0; i < posAttr.count; i++) {
            const x = posAttr.getX(i);
            const waveY = Math.sin(x * freq + t * speed + idx) * amp;
            const waveZ = Math.cos(x * (freq * 0.8) + t * speed) * (amp * 0.8);
            posAttr.setY(i, item.baseY[i] + waveY + mouseY * 1.2);
            posAttr.setZ(i, item.baseZ[i] + waveZ);
        }
        posAttr.needsUpdate = true;
        item.geometry.computeVertexNormals();
    });

    // 2. Queda e balanço leve das pétalas botânicas
    petals.forEach((p) => {
        p.mesh.position.y -= p.fallSpeed;
        p.mesh.position.x += Math.sin(t * p.swaySpeed + p.phase) * p.swayAmp + mouseX * 0.01;
        p.mesh.rotation.x += p.rotSpeedX;
        p.mesh.rotation.y += p.rotSpeedY;

        // Reaparece suavemente no topo quando sai por baixo da tela
        if (p.mesh.position.y < -25) {
            p.mesh.position.y = 25;
            p.mesh.position.x = (Math.random() - 0.5) * 65;
        }
    });

    // 3. Paralaxe elegante acompanhando o mouse e o scroll
    mainGroup.rotation.y += 0.04 * (mouseX * 0.18 - mainGroup.rotation.y);
    mainGroup.rotation.x += 0.04 * (-mouseY * 0.12 - mainGroup.rotation.x);
    mainGroup.position.y += 0.05 * (currentScrollY * 0.008 - mainGroup.position.y);

    renderer.render(scene, camera);
}
animate3D();


/* ==========================================================================
2. CARROSSEL DE 3 CARDS VERTICAIS (CENTRO NÍTIDO + LATERAIS EMBAÇADOS)
   ========================================================================== */
const cards = document.querySelectorAll('.carousel-card');
const prevBtn = document.getElementById('prevBtn');
const nextBtn = document.getElementById('nextBtn');

let currentIndex = 0;

function updateCarousel() {
    const total = cards.length;

    cards.forEach((card, index) => {
        card.classList.remove('active', 'prev', 'next');

        if (index === currentIndex) {
            card.classList.add('active');
        } else if (index === (currentIndex - 1 + total) % total) {
            card.classList.add('prev');
        } else if (index === (currentIndex + 1) % total) {
            card.classList.add('next');
        }
    });
}

nextBtn.addEventListener('click', () => {
    currentIndex = (currentIndex + 1) % cards.length;
    updateCarousel();
});

prevBtn.addEventListener('click', () => {
    currentIndex = (currentIndex - 1 + cards.length) % cards.length;
    updateCarousel();
});

updateCarousel();


/* ==========================================================================
3. CERA DE CHOCOLATE (COMEÇA A CAIR QUANDO O CADASTRO APARECE NA TELA)
   ========================================================================== */
const cera = document.getElementById('ceraCaindo');
const menosMovimento = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const arquivoCera = menosMovimento ? cera.dataset.parada : cera.dataset.animada;

function soltarCera() {
    cera.addEventListener('load', () => cera.classList.add('visivel'), { once: true });
    cera.src = arquivoCera;
}

if ('IntersectionObserver' in window) {
    // Baixa o arquivo um pouco antes, para a cera não atrasar ao chegar na seção
    const preCarregar = new IntersectionObserver((itens, obs) => {
        if (!itens[0].isIntersecting) return;
        obs.disconnect();
        new Image().src = arquivoCera;
    }, { rootMargin: '900px 0px' });
    preCarregar.observe(cera.parentElement);

    const aparecer = new IntersectionObserver((itens, obs) => {
        if (!itens[0].isIntersecting) return;
        obs.disconnect();
        soltarCera();
    }, { threshold: 0.3 });
    aparecer.observe(cera.parentElement);
} else {
    soltarCera();
}


/* ==========================================================================
4. FORMULÁRIO DE CADASTRO DE CLIENTES -> REDIRECIONAMENTO PARA WHATSAPP
   ========================================================================== */
const cadastroForm = document.getElementById('cadastroForm');
const formFeedback = document.getElementById('formFeedback');

cadastroForm.addEventListener('submit', function(e) {
    e.preventDefault();

    const nome = document.getElementById('nome').value.trim();
    const whatsapp = document.getElementById('whatsapp').value.trim();
    const servico = document.getElementById('servico').value;

    const clientes = JSON.parse(localStorage.getItem('clientes_espaco_carina') || '[]');
    clientes.push({ nome, whatsapp, servico, data: new Date().toLocaleDateString() });
    localStorage.setItem('clientes_espaco_carina', JSON.stringify(clientes));

    formFeedback.textContent = `Obrigada, ${nome}! Redirecionando para o WhatsApp...`;

    const numeroClinica = "5567996280173"; 
    const mensagem = `Olá, me chamo ${nome}. Gostaria de agendar um horário (Interesse: ${servico}).`;
    const urlWhatsApp = `https://wa.me/${numeroClinica}?text=${encodeURIComponent(mensagem)}`;

    window.open(urlWhatsApp, '_blank');

    cadastroForm.reset();
});