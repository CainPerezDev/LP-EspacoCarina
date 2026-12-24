/* ==========================================================================
0. BASE: MOVIMENTO DO MOUSE / DEDO, COMPARTILHADO POR TODA A PÁGINA
   ========================================================================== */
const menosMovimento = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const limitar = (v, min, max) => Math.min(max, Math.max(min, v));

// x e y vão de -1 a 1 (centro da tela = 0). "alvo" é o ponto real; x/y seguem com suavidade.
const ponteiro = { x: 0, y: 0, alvoX: 0, alvoY: 0, velX: 0, velY: 0, ultimo: -9999 };

function moverPonteiro(clientX, clientY) {
    const nx = (clientX / window.innerWidth) * 2 - 1;
    const ny = (clientY / window.innerHeight) * 2 - 1;
    // Ignora o salto entre um toque e outro, para as pétalas não dispararem
    if (performance.now() - ponteiro.ultimo < 120) {
        ponteiro.velX = limitar(ponteiro.velX + (nx - ponteiro.alvoX), -0.6, 0.6);
        ponteiro.velY = limitar(ponteiro.velY + (ny - ponteiro.alvoY), -0.6, 0.6);
    }
    ponteiro.alvoX = nx;
    ponteiro.alvoY = ny;
    ponteiro.ultimo = performance.now();
}

window.addEventListener('mousemove', (e) => moverPonteiro(e.clientX, e.clientY), { passive: true });
['touchstart', 'touchmove'].forEach((tipo) => {
    window.addEventListener(tipo, (e) => {
        moverPonteiro(e.touches[0].clientX, e.touches[0].clientY);
    }, { passive: true });
});

const aCadaQuadro = []; // funções chamadas a cada quadro: (tempo em segundos, delta)

let tempoAnterior = performance.now();
function quadro(agora) {
    const dt = Math.min((agora - tempoAnterior) / 1000, 0.05);
    tempoAnterior = agora;
    const t = agora / 1000;

    // Sem interação há 3 s: movimento lento automático (mantém o celular vivo)
    if (agora - ponteiro.ultimo > 3000) {
        ponteiro.alvoX += (Math.sin(t * 0.6) * 0.45 - ponteiro.alvoX) * 0.02;
        ponteiro.alvoY += (Math.cos(t * 0.45) * 0.35 - ponteiro.alvoY) * 0.02;
    }
    const suave = 1 - Math.exp(-dt * 6);
    ponteiro.x += (ponteiro.alvoX - ponteiro.x) * suave;
    ponteiro.y += (ponteiro.alvoY - ponteiro.y) * suave;

    aCadaQuadro.forEach((fn) => fn(t, dt));

    ponteiro.velX *= Math.exp(-dt * 7);
    ponteiro.velY *= Math.exp(-dt * 7);
    if (!menosMovimento) requestAnimationFrame(quadro);
}

// Avisa quando um elemento entra ou sai da tela
function observarTela(elemento, aoMudar, opcoes) {
    if (!('IntersectionObserver' in window)) { aoMudar(true); return; }
    new IntersectionObserver((itens) => {
        aoMudar(itens[itens.length - 1].isIntersecting);
    }, opcoes).observe(elemento);
}


/* ==========================================================================
1. FUNDO 3D: FITAS DE SEDA + PÉTALAS QUE SEGUEM O MOUSE / DEDO
   ========================================================================== */
function iniciarFundo3D() {
    const canvas = document.getElementById('bg-canvas');
    const celular = window.innerWidth < 850;
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(60, 1, 0.1, 1000);
    camera.position.z = 32;

    const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));

    const grupo = new THREE.Group();
    scene.add(grupo);

    // --- A. FITAS DE SEDA: dobras, torção e brilho calculados na placa de vídeo ---
    const vertexSeda = `
        uniform float uT, uY, uAmp, uFreq, uFase, uLargura, uTorcao;
        uniform vec2 uMouse;
        varying vec2 vUv;
        varying vec3 vNormal, vPos;

        vec3 seda(vec2 p) {
            float x = (p.x - 0.5) * 170.0;
            float v = p.y - 0.5;
            float meio = uAmp * sin(x * uFreq + uT * 0.35 + uFase)
                       + uAmp * 0.38 * sin(x * uFreq * 2.3 - uT * 0.27 + uFase * 1.7);
            float giro = uTorcao * sin(x * uFreq * 0.9 + uT * 0.22 + uFase)
                       + 0.35 * sin(x * uFreq * 2.1 - uT * 0.18);
            float larg = uLargura * (0.85 + 0.25 * sin(x * 0.05 + uFase * 2.0 + uT * 0.12));
            // dobras do tecido, que correm ao longo da fita
            float dobra = sin(v * 11.0 + x * 0.11 + uT * 0.40 + uFase) * 0.75
                        + sin(v * 21.0 - x * 0.07 + uT * 0.31) * 0.28;
            float off = v * larg;
            // o tecido se ergue suavemente perto do mouse / dedo
            float perto = exp(-pow((x - uMouse.x) / 15.0, 2.0));
            return vec3(
                x,
                uY + meio + off * cos(giro) + perto * uMouse.y * 0.22,
                off * sin(giro) + dobra + perto * 2.2
            );
        }

        void main() {
            vUv = uv;
            vec3 p = seda(uv);
            vec3 dx = seda(uv + vec2(0.002, 0.0)) - p;
            vec3 dy = seda(uv + vec2(0.0, 0.01)) - p;
            vNormal = normalize(normalMatrix * cross(dx, dy));
            vec4 mv = modelViewMatrix * vec4(p, 1.0);
            vPos = mv.xyz;
            gl_Position = projectionMatrix * mv;
        }`;

    const fragmentSeda = `
        uniform vec3 uSombra, uCor, uLuz;
        uniform float uOpacidade;
        varying vec2 vUv;
        varying vec3 vNormal, vPos;

        void main() {
            vec3 n = normalize(vNormal);
            vec3 olho = normalize(-vPos);
            if (dot(n, olho) < 0.0) n = -n;
            vec3 luz = normalize(vec3(-0.45, 0.75, 0.6));
            float difusa = dot(n, luz) * 0.5 + 0.5;
            float brilho = pow(max(dot(n, normalize(luz + olho)), 0.0), 26.0);
            float contorno = pow(1.0 - max(dot(n, olho), 0.0), 2.5);

            vec3 cor = mix(uSombra, uCor, smoothstep(0.15, 0.72, difusa));
            cor = mix(cor, uLuz, smoothstep(0.70, 1.0, difusa) * 0.65);
            cor += uLuz * brilho * 0.30 + uLuz * contorno * 0.10;

            float borda = smoothstep(0.0, 0.07, vUv.y) * smoothstep(1.0, 0.93, vUv.y);
            gl_FragColor = vec4(cor, borda * uOpacidade * (0.72 + 0.28 * (1.0 - difusa)));
        }`;

    const cor = (hex) => new THREE.Color(hex);
    const fitas = [
        // do fundo para a frente: creme rosé, verde oliva da marca, rosa terracota
        { y: 9,   z: -16, amp: 5.0, freq: 0.055, fase: 0.4, largura: 21, torcao: 0.55, op: 0.62, cores: [0xe2bfb0, 0xf3d9cc, 0xfffaf5] },
        { y: -13, z: -9,  amp: 4.2, freq: 0.066, fase: 2.3, largura: 15, torcao: 0.75, op: 0.50, cores: [0x9fae8d, 0xcfd6bd, 0xfbfaee] },
        { y: 1,   z: -5,  amp: 5.6, freq: 0.050, fase: 4.4, largura: 11, torcao: 0.90, op: 0.50, cores: [0xc48b83, 0xe9bfb4, 0xfff3ec] }
    ].map((f, i) => {
        const material = new THREE.ShaderMaterial({
            vertexShader: vertexSeda,
            fragmentShader: fragmentSeda,
            transparent: true,
            depthWrite: false,
            side: THREE.DoubleSide,
            uniforms: {
                uT: { value: 0 }, uMouse: { value: new THREE.Vector2() },
                uY: { value: f.y }, uAmp: { value: f.amp }, uFreq: { value: f.freq },
                uFase: { value: f.fase }, uLargura: { value: f.largura }, uTorcao: { value: f.torcao },
                uOpacidade: { value: f.op },
                uSombra: { value: cor(f.cores[0]) }, uCor: { value: cor(f.cores[1]) }, uLuz: { value: cor(f.cores[2]) }
            }
        });
        const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1, celular ? 160 : 280, 36), material);
        mesh.frustumCulled = false; // a forma real só existe no shader
        mesh.position.z = f.z;
        mesh.rotation.z = -0.16 + i * 0.07;
        mesh.renderOrder = i;
        grupo.add(mesh);
        return material;
    });

    // --- B. PÉTALAS CURVAS, com miolo mais escuro ---
    function criarPetala(corMiolo, corPonta) {
        const g = new THREE.PlaneGeometry(1, 1, 8, 10);
        const pos = g.attributes.position;
        const cores = [];
        const a = cor(corMiolo), b = cor(corPonta), c = new THREE.Color();
        for (let i = 0; i < pos.count; i++) {
            const u = pos.getX(i) * 2;          // -1 a 1, de lado a lado
            const v = pos.getY(i) + 0.5;        // 0 (base) a 1 (ponta)
            const larg = Math.pow(Math.sin(Math.PI * Math.pow(v, 0.75) * 0.94 + 0.05), 0.8) * 0.62;
            pos.setXYZ(i, u * larg, (v - 0.5) * 1.9 - u * u * 0.06, u * u * larg * 0.55 + Math.pow(v - 0.35, 2) * 0.9);
            c.copy(a).lerp(b, Math.pow(v, 0.7));
            cores.push(c.r, c.g, c.b);
        }
        g.setAttribute('color', new THREE.Float32BufferAttribute(cores, 3));
        g.computeVertexNormals();
        return g;
    }
    const formas = [
        criarPetala(0xa8605c, 0xecbdb4),
        criarPetala(0xc58a7c, 0xfbe3d8),
        criarPetala(0x5f7356, 0xb7c4a2)
    ];
    const materialPetala = new THREE.MeshStandardMaterial({
        vertexColors: true, roughness: 0.55, transparent: true, opacity: 0.82, side: THREE.DoubleSide
    });

    const LIMITE_Y = 24;
    let limiteX = 40;
    const petalas = Array.from({ length: celular ? 20 : 38 }, (_, i) => {
        const mesh = new THREE.Mesh(formas[i % 5 === 4 ? 2 : i % 2], materialPetala);
        mesh.renderOrder = 10;
        const perto = Math.random();
        mesh.position.set((Math.random() - 0.5) * 80, (Math.random() - 0.5) * 48, -10 + perto * 20);
        mesh.scale.setScalar(0.55 + Math.random() * 0.75);
        mesh.rotation.set(Math.random() * 6, Math.random() * 6, Math.random() * 6);
        grupo.add(mesh);
        return {
            mesh, vx: 0, vy: 0, giro: 0,
            queda: 0.7 + Math.random() * 0.9,
            balanco: 0.5 + Math.random() * 0.8,
            fase: Math.random() * 6.28,
            rx: (Math.random() - 0.5) * 0.8, ry: (Math.random() - 0.5) * 0.9
        };
    });

    scene.add(new THREE.AmbientLight(0xfff1ea, 0.85));
    const sol = new THREE.DirectionalLight(0xfffaf5, 0.7);
    sol.position.set(-10, 20, 25);
    scene.add(sol);

    function ajustarTamanho() {
        camera.aspect = window.innerWidth / window.innerHeight;
        camera.updateProjectionMatrix();
        renderer.setSize(window.innerWidth, window.innerHeight, false);
        limiteX = Math.tan(Math.PI / 6) * 42 * camera.aspect + 4;
        if (menosMovimento) renderer.render(scene, camera);
    }
    window.addEventListener('resize', ajustarTamanho);
    ajustarTamanho();

    const altura = Math.tan(Math.PI / 6) * 32; // metade da altura visível em z = 0

    aCadaQuadro.push((t, dt) => {
        const mx = ponteiro.x * altura * camera.aspect;
        const my = -ponteiro.y * altura;
        const rolagem = window.scrollY;

        fitas.forEach((m) => {
            m.uniforms.uT.value = t + rolagem * 0.0016; // a seda também corre com a rolagem
            m.uniforms.uMouse.value.set(mx, my);
        });

        petalas.forEach((p) => {
            const pos = p.mesh.position;
            const dx = mx - pos.x;
            const dy = my - (pos.y + grupo.position.y);
            const dist = Math.hypot(dx, dy) + 0.001;
            const forca = Math.exp(-(dist * dist) / 190);

            // 1) são levadas na direção do gesto; 2) giram em volta do ponteiro; 3) chegam mais perto dele
            p.vx += (ponteiro.velX * 95 * forca + (-dy / dist) * forca * 7 + (dx / dist) * forca * 5) * dt;
            p.vy += (-ponteiro.velY * 95 * forca + (dx / dist) * forca * 7 + (dy / dist) * forca * 5) * dt;
            const freio = Math.exp(-dt * 1.3);
            p.vx *= freio;
            p.vy *= freio;

            pos.x += (p.vx + Math.sin(t * p.balanco + p.fase) * 0.9 + ponteiro.x * 0.5) * dt;
            pos.y += (p.vy - p.queda) * dt;

            const embalo = 1 + Math.min(Math.hypot(p.vx, p.vy) * 0.35, 4);
            p.mesh.rotation.x += p.rx * embalo * dt;
            p.mesh.rotation.y += p.ry * embalo * dt;
            p.mesh.rotation.z += p.vx * 0.05 * dt;

            if (pos.y < -LIMITE_Y - 3) { pos.y = LIMITE_Y + 3; pos.x = (Math.random() - 0.5) * 2 * limiteX; }
            if (pos.y > LIMITE_Y + 6) pos.y = -LIMITE_Y;
            if (pos.x > limiteX) pos.x = -limiteX;
            if (pos.x < -limiteX) pos.x = limiteX;
        });

        grupo.rotation.y = ponteiro.x * 0.07;
        grupo.rotation.x = ponteiro.y * 0.045;
        renderer.render(scene, camera);
    });
}

// Se a biblioteca 3D não carregar, o restante da página continua funcionando
try {
    if (window.THREE) iniciarFundo3D();
} catch (erro) {
    console.warn('Fundo 3D indisponível neste aparelho.', erro);
}


/* ==========================================================================
2. FOTO DA CARINA EM 3D (INCLINA E GANHA PROFUNDIDADE COM O MOUSE / DEDO)
   ========================================================================== */
const foto3D = document.getElementById('foto3D');
let fotoVisivel = true;
observarTela(foto3D, (v) => { fotoVisivel = v; });

aCadaQuadro.push(() => {
    if (!fotoVisivel) return;
    foto3D.style.setProperty('--mx', ponteiro.x.toFixed(3));
    foto3D.style.setProperty('--my', ponteiro.y.toFixed(3));
});


/* ==========================================================================
3. CARROSSEL 3D (SETAS, ARRASTE, TOQUE, TECLADO E BOLINHAS)
   ========================================================================== */
const palco = document.getElementById('carouselTrack');
const cards = [...palco.querySelectorAll('.carousel-card')];
const pontos = document.getElementById('carouselDots');
const total = cards.length;

let posicao = 0;      // posição animada (com casas decimais durante o movimento)
let destino = 0;      // card para onde o carrossel está indo
let arrasto = null;
let mouseNoPalco = false;
let carrosselVisivel = false;
let ultimaAcao = performance.now();

const indiceAtual = () => ((Math.round(destino) % total) + total) % total;

cards.forEach((card, i) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.setAttribute('aria-label', `Ver ${card.querySelector('h3').textContent}`);
    b.addEventListener('click', () => irPara(i));
    pontos.appendChild(b);
});

// Distância do card até o centro, pelo caminho mais curto do círculo
function distancia(i, ref) {
    let d = (i - ref) % total;
    if (d > total / 2) d -= total;
    if (d < -total / 2) d += total;
    return d;
}

function desenharCarrossel() {
    const passo = Math.min(palco.clientWidth * 0.36, 290);
    cards.forEach((card, i) => {
        const d = distancia(i, posicao);
        const a = Math.abs(d);
        const s = Math.sign(d) * Math.min(a, 1.6);
        card.style.transform =
            `translate3d(${s * passo}px, ${a * 10}px, ${-Math.min(a, 2) * 190}px) rotateY(${-s * 34}deg)`;
        card.style.opacity = limitar(1.75 - a, 0, 1);
        card.style.zIndex = 10 - Math.round(a * 3);
        card.style.setProperty('--sombra', limitar(a, 0, 1).toFixed(3));
        card.style.setProperty('--desvio', limitar(d, -1.5, 1.5).toFixed(3));
    });
}

function atualizarAtivo() {
    const atual = indiceAtual();
    cards.forEach((card, i) => {
        const ativo = i === atual;
        card.classList.toggle('active', ativo);
        card.setAttribute('aria-hidden', String(!ativo));
        card.querySelectorAll('a').forEach((a) => { a.tabIndex = ativo ? 0 : -1; });
        pontos.children[i].classList.toggle('ativo', ativo);
        if (ativo) pontos.children[i].setAttribute('aria-current', 'true');
        else pontos.children[i].removeAttribute('aria-current');
    });
}

function mudarDestino(novo) {
    destino = novo;
    ultimaAcao = performance.now();
    atualizarAtivo();
    if (menosMovimento) { posicao = destino; desenharCarrossel(); }
}
const irPara = (i) => mudarDestino(Math.round(destino) + distancia(i, Math.round(destino)));
const avancar = (n) => mudarDestino(Math.round(destino) + n);

document.getElementById('nextBtn').addEventListener('click', () => avancar(1));
document.getElementById('prevBtn').addEventListener('click', () => avancar(-1));

palco.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowRight') { e.preventDefault(); avancar(1); }
    if (e.key === 'ArrowLeft') { e.preventDefault(); avancar(-1); }
});

palco.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    arrasto = { x: e.clientX, base: posicao, moveu: 0, id: e.pointerId };
});
window.addEventListener('pointermove', (e) => {
    if (!arrasto || e.pointerId !== arrasto.id) return;
    const dx = e.clientX - arrasto.x;
    arrasto.moveu = Math.max(arrasto.moveu, Math.abs(dx));
    if (arrasto.moveu > 6) {
        palco.classList.add('arrastando');
        posicao = destino = arrasto.base - dx / Math.min(palco.clientWidth * 0.6, 300);
        desenharCarrossel();
    }
});
let bloquearClique = false;
function soltar(e) {
    if (!arrasto || e.pointerId !== arrasto.id) return;
    const dx = e.clientX - arrasto.x;
    const { base, moveu } = arrasto;
    arrasto = null;
    palco.classList.remove('arrastando');
    if (moveu > 6) {
        bloquearClique = true;
        setTimeout(() => { bloquearClique = false; }, 0);
        // um gesto curto já é suficiente para passar o card
        const inicio = Math.round(base);
        const alvo = Math.round(destino);
        mudarDestino(alvo === inicio && Math.abs(dx) > 35 ? inicio - Math.sign(dx) : alvo);
    }
}
window.addEventListener('pointerup', soltar);
window.addEventListener('pointercancel', soltar);
palco.addEventListener('dragstart', (e) => e.preventDefault());

palco.addEventListener('click', (e) => {
    const card = e.target.closest('.carousel-card');
    if (bloquearClique) { e.preventDefault(); return; }
    if (card && !card.classList.contains('active')) {
        e.preventDefault();
        irPara(cards.indexOf(card));
    }
}, true);

palco.addEventListener('mouseenter', () => { mouseNoPalco = true; });
palco.addEventListener('mouseleave', () => { mouseNoPalco = false; });
observarTela(palco, (v) => { carrosselVisivel = v; ultimaAcao = performance.now(); }, { threshold: 0.4 });

aCadaQuadro.push((t, dt) => {
    if (!carrosselVisivel) return;
    if (!arrasto) {
        const parado = !mouseNoPalco && !palco.contains(document.activeElement);
        if (parado && performance.now() - ultimaAcao > 5500) avancar(1);
        posicao += (destino - posicao) * (1 - Math.exp(-dt * 6.5));
        desenharCarrossel();
    }
    const ativo = cards[indiceAtual()];
    ativo.style.setProperty('--mx', ponteiro.x.toFixed(3));
    ativo.style.setProperty('--my', ponteiro.y.toFixed(3));
});

window.addEventListener('resize', desenharCarrossel);
atualizarAtivo();
desenharCarrossel();


/* ==========================================================================
4. TEXTOS E BLOCOS QUE SURGEM CONFORME A PÁGINA AVANÇA
   ========================================================================== */
if ('IntersectionObserver' in window && !menosMovimento) {
    document.documentElement.classList.add('com-revelar');
    const revelar = new IntersectionObserver((itens) => {
        itens.filter((i) => i.isIntersecting).forEach((item, ordem) => {
            item.target.style.transitionDelay = `${ordem * 110}ms`;
            item.target.classList.add('revelado');
            revelar.unobserve(item.target);
        });
    }, { threshold: 0.15, rootMargin: '0px 0px -6% 0px' });
    document.querySelectorAll('.revelar').forEach((el) => revelar.observe(el));
}


/* ==========================================================================
5. CERA DE CHOCOLATE (CAI QUANDO O CADASTRO APARECE E RECOMEÇA A CADA VISITA)
   ========================================================================== */
const cenaCera = document.getElementById('cenaCera');
const cera = document.getElementById('ceraCaindo');
const arquivoCera = menosMovimento ? cera.dataset.parada : cera.dataset.animada;
let ceraBaixada = null;   // promessa com o arquivo, baixado uma única vez
let ceraUrl = null;
let ceraNaTela = false;

function baixarCera() {
    if (!ceraBaixada) {
        ceraBaixada = fetch(arquivoCera)
            .then((r) => (r.ok ? r.blob() : null))
            .catch(() => null); // página aberta direto do arquivo: usa o caminho normal
    }
    return ceraBaixada;
}

async function soltarCera() {
    const blob = await baixarCera();
    if (!ceraNaTela) return;
    if (ceraUrl) URL.revokeObjectURL(ceraUrl);
    ceraUrl = blob ? URL.createObjectURL(blob) : null; // endereço novo = animação do começo
    cera.onload = () => cenaCera.classList.add('visivel');
    cera.src = ceraUrl || arquivoCera;
}

observarTela(cenaCera.parentElement, (v) => { if (v) baixarCera(); }, { rootMargin: '900px 0px' });
observarTela(cenaCera.parentElement, (v) => {
    if (v && !ceraNaTela) { ceraNaTela = true; soltarCera(); }
}, { threshold: 0.25 });
observarTela(cenaCera.parentElement, (v) => {
    if (!v && ceraNaTela) { ceraNaTela = false; cenaCera.classList.remove('visivel'); }
});

aCadaQuadro.push(() => {
    if (!ceraNaTela) return;
    cenaCera.style.setProperty('--mx', ponteiro.x.toFixed(3));
    cenaCera.style.setProperty('--my', ponteiro.y.toFixed(3));
});


/* ==========================================================================
6. AGENDAMENTO EM 3 PASSOS -> MENSAGEM PRONTA NO WHATSAPP
   ========================================================================== */
const cadastroForm = document.getElementById('cadastroForm');
const formFeedback = document.getElementById('formFeedback');
const passos = [...cadastroForm.querySelectorAll('.passo')];
const etapas = [...document.querySelectorAll('.etapas li')];
const barraEtapas = document.getElementById('barraEtapas');
const btnVoltar = document.getElementById('btnVoltar');
const btnContinuar = document.getElementById('btnContinuar');
const btnEnviar = document.getElementById('btnEnviar');
const campoNome = document.getElementById('nome');
const campoWhats = document.getElementById('whatsapp');
const listaDias = document.getElementById('listaDias');
let passoAtual = 0;

// Próximos 14 dias, a partir de amanhã. Para esconder um dia da semana,
// coloque o número dele em DIAS_FECHADOS (0 = domingo, 1 = segunda ... 6 = sábado).
const DIAS_FECHADOS = [];
const FERIADOS = ['25/12', '01/01'];
for (let i = 1; i <= 14; i++) {
    const dia = new Date();
    dia.setDate(dia.getDate() + i);
    const diaMes = dia.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });
    if (DIAS_FECHADOS.includes(dia.getDay()) || FERIADOS.includes(diaMes)) continue;
    const parte = (o) => dia.toLocaleDateString('pt-BR', o).replace('.', '');
    const rotulo = document.createElement('label');
    rotulo.className = 'opcao dia';
    const input = document.createElement('input');
    input.type = 'radio';
    input.name = 'dia';
    input.value = `${parte({ weekday: 'long' })}, ${parte({ day: '2-digit', month: '2-digit' })}`;
    const texto = document.createElement('span');
    [['small', parte({ weekday: 'short' })], ['strong', String(dia.getDate())], ['small', parte({ month: 'short' })]]
        .forEach(([tag, valor]) => {
            const el = document.createElement(tag);
            el.textContent = valor;
            texto.appendChild(el);
        });
    rotulo.append(input, texto);
    listaDias.appendChild(rotulo);
}

const marcados = (nome) => [...cadastroForm.querySelectorAll(`input[name="${nome}"]:checked`)].map((i) => i.value);
const soNumeros = (v) => v.replace(/\D/g, '');

function dadosAgendamento() {
    return {
        nome: campoNome.value.trim(),
        whatsapp: campoWhats.value.trim(),
        servico: marcados('servico').join(', '),
        dia: marcados('dia')[0] || '',
        periodo: marcados('periodo')[0] || ''
    };
}

function montarMensagem(d) {
    const quando = [d.dia, d.periodo && `período da ${d.periodo.toLowerCase()}`].filter(Boolean).join(', ');
    return `Olá, me chamo ${d.nome || '...'}. Gostaria de agendar um horário (Interesse: ${d.servico || '...'}).`
        + (quando ? ` Minha preferência: ${quando}.` : '')
        + (d.whatsapp ? ` Meu WhatsApp: ${d.whatsapp}.` : '');
}

function atualizarResumo() {
    document.getElementById('resumoMensagem').textContent = montarMensagem(dadosAgendamento());
}

function avisar(texto, erro) {
    formFeedback.textContent = texto;
    formFeedback.classList.toggle('erro', Boolean(erro));
}

function validar(n) {
    if (n === 0 && !marcados('servico').length) {
        avisar('Escolha pelo menos uma opção para continuar.', true);
        return false;
    }
    if (n === 2) {
        const nomeOk = campoNome.value.trim().length >= 2;
        const digitos = soNumeros(campoWhats.value).length;
        const whatsOk = digitos === 10 || digitos === 11;
        campoNome.setAttribute('aria-invalid', String(!nomeOk));
        campoWhats.setAttribute('aria-invalid', String(!whatsOk));
        if (!nomeOk) { avisar('Digite seu nome.', true); campoNome.focus(); return false; }
        if (!whatsOk) { avisar('Digite o WhatsApp com DDD, por exemplo (67) 99999-9999.', true); campoWhats.focus(); return false; }
    }
    return true;
}

function mostrarPasso(n, focar) {
    const voltando = n < passoAtual;
    passoAtual = n;
    cadastroForm.classList.toggle('voltando', voltando);
    passos.forEach((p, i) => { p.hidden = i !== n; });
    etapas.forEach((e, i) => {
        e.classList.toggle('feita', i < n);
        e.classList.toggle('atual', i === n);
        if (i === n) e.setAttribute('aria-current', 'step'); else e.removeAttribute('aria-current');
    });
    barraEtapas.style.transform = `scaleX(${n / (passos.length - 1)})`;
    btnVoltar.hidden = n === 0;
    btnContinuar.hidden = n === passos.length - 1;
    btnEnviar.hidden = n !== passos.length - 1;
    avisar('');
    atualizarResumo();
    if (focar) passos[n].querySelector('legend').focus({ preventScroll: true });
}

btnContinuar.addEventListener('click', () => { if (validar(passoAtual)) mostrarPasso(passoAtual + 1, true); });
btnVoltar.addEventListener('click', () => mostrarPasso(passoAtual - 1, true));

// Máscara (67) 99999-9999
campoWhats.addEventListener('input', () => {
    let n = soNumeros(campoWhats.value);
    if (n.length > 11 && n.startsWith('55')) n = n.slice(2); // número colado com +55
    n = n.slice(0, 11);
    const corte = n.length > 10 ? 7 : 6;
    let r = n;
    if (n.length > 2) r = `(${n.slice(0, 2)}) ${n.slice(2, corte)}`;
    if (n.length > corte) r += `-${n.slice(corte)}`;
    campoWhats.value = r;
});

cadastroForm.addEventListener('input', (e) => {
    e.target.removeAttribute('aria-invalid');
    if (formFeedback.classList.contains('erro')) avisar('');
    atualizarResumo();
});

// "Agendar" nos cards do carrossel já deixa o serviço marcado
document.querySelectorAll('[data-servico]').forEach((link) => {
    link.addEventListener('click', () => {
        const opcao = [...cadastroForm.querySelectorAll('input[name="servico"]')]
            .find((i) => i.value === link.dataset.servico);
        if (opcao) opcao.checked = true;
        mostrarPasso(0);
    });
});

cadastroForm.addEventListener('submit', (e) => {
    e.preventDefault();
    // Enter nos primeiros passos apenas avança
    if (passoAtual < passos.length - 1) { btnContinuar.click(); return; }
    if (!validar(2)) return;

    const dados = dadosAgendamento();
    try {
        const clientes = JSON.parse(localStorage.getItem('clientes_espaco_carina') || '[]');
        clientes.push({ ...dados, data: new Date().toLocaleDateString() });
        localStorage.setItem('clientes_espaco_carina', JSON.stringify(clientes));
    } catch (erro) { /* navegação privada: segue sem salvar */ }

    const numeroClinica = "5567996280173";
    const urlWhatsApp = `https://wa.me/${numeroClinica}?text=${encodeURIComponent(montarMensagem(dados))}`;
    window.open(urlWhatsApp, '_blank');

    cadastroForm.reset();
    mostrarPasso(0);
    avisar(`Obrigada, ${dados.nome}! Envie a mensagem no WhatsApp para confirmar. `);
    // Se o navegador bloquear a nova aba, o link continua disponível
    const link = document.createElement('a');
    link.href = urlWhatsApp;
    link.target = '_blank';
    link.rel = 'noopener';
    link.textContent = 'Abrir o WhatsApp';
    formFeedback.appendChild(link);
});

mostrarPasso(0);


/* ==========================================================================
7. LIGA AS ANIMAÇÕES
   ========================================================================== */
requestAnimationFrame(quadro);
