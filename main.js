// Ferro: WebGL2 setup, the magnet (your cursor, or a card you hover), hold-to-pull
// droplets, the quiet-hours switch, the word on the wall, and the scroll story.
import { vertex, fragment } from './fluid.js';

const canvas = document.querySelector('#stage');
const gl = canvas.getContext('webgl2', {
	antialias: false,
	alpha: false,
	powerPreference: 'high-performance',
});
if (!gl) {
	document.documentElement.classList.add('no-webgl');
	throw new Error('WebGL2 not available');
}
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;

function compile(type, src) {
	const s = gl.createShader(type);
	gl.shaderSource(s, src);
	gl.compileShader(s);
	if (!gl.getShaderParameter(s, gl.COMPILE_STATUS))
		throw new Error(gl.getShaderInfoLog(s));
	return s;
}
const prog = gl.createProgram();
gl.attachShader(prog, compile(gl.VERTEX_SHADER, vertex));
gl.attachShader(prog, compile(gl.FRAGMENT_SHADER, fragment));
gl.linkProgram(prog);
if (!gl.getProgramParameter(prog, gl.LINK_STATUS))
	throw new Error(gl.getProgramInfoLog(prog));
gl.useProgram(prog);
gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
gl.bufferData(
	gl.ARRAY_BUFFER,
	new Float32Array([-1, -1, 3, -1, -1, 3]),
	gl.STATIC_DRAW,
);
gl.enableVertexAttribArray(0);
gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
const U = {};
for (const n of [
	'uRes',
	'uTime',
	'uCam',
	'uLook',
	'uCenter',
	'uSize',
	'uMag',
	'uPull',
	'uCalm',
	'uDrop',
	'uBg',
	'uWordCol',
	'uWord',
	'uWordAmt',
	'uMotion',
])
	U[n] = gl.getUniformLocation(prog, n);

// --- the word on the back wall ------------------------------------------------
const wordCanvas = document.createElement('canvas');
wordCanvas.width = 2048;
wordCanvas.height = 1024;
const wctx = wordCanvas.getContext('2d');
const wordTex = gl.createTexture();
gl.bindTexture(gl.TEXTURE_2D, wordTex);
gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
function drawWord(text, x, y) {
	wctx.fillStyle = '#000';
	wctx.fillRect(0, 0, 2048, 1024);
	wctx.fillStyle = '#fff';
	wctx.textAlign = 'center';
	wctx.textBaseline = 'middle';
	let size = 620;
	wctx.font = `900 ${size}px Switzer`;
	while (wctx.measureText(text).width > 1900 && size > 200)
		wctx.font = `900 ${(size -= 20)}px Switzer`;
	wctx.save();
	wctx.translate(1024 + x * 1024, 512 - y * 512);
	wctx.scale(1, innerWidth / innerHeight / 2); // the texture is 2:1, the screen isn't
	wctx.fillText(text, 0, 0);
	wctx.restore();
	gl.bindTexture(gl.TEXTURE_2D, wordTex);
	gl.texImage2D(
		gl.TEXTURE_2D,
		0,
		gl.RGBA,
		gl.RGBA,
		gl.UNSIGNED_BYTE,
		wordCanvas,
	);
}

// --- springs --------------------------------------------------------------------
const spring = (v, k = 60, damp = 13) => ({ v, t: v, vel: 0, k, damp });
const step = (s, dt) => {
	s.vel += (s.k * (s.t - s.v) - s.damp * s.vel) * dt;
	s.v += s.vel * dt;
};
const S = {
	cx: spring(0),
	size: spring(1),
	mx: spring(0.6, 90, 14),
	my: spring(0.9, 90, 14),
	mz: spring(0.4, 90, 14),
	pull: spring(0, 30, 8),
	calm: spring(0, 18, 9),
	word: spring(1, 40, 12),
};
const bg = { v: [0.14, 0.21, 1], t: [0.14, 0.21, 1] },
	wordCol = { v: [0.3, 0.4, 1], t: [0.3, 0.4, 1] };
const hex = (h) =>
	[1, 3, 5].map((i) => (parseInt(h.slice(i, i + 2), 16) / 255) ** 2.2);

// --- camera and the magnet ---------------------------------------------------------
const CAM = [0, 1.75, 4.4],
	LOOK = [0, 0.55, 0],
	MAG_Y = 0.95;
const sub = (a, b) => a.map((v, i) => v - b[i]);
const add = (a, b) => a.map((v, i) => v + b[i]);
const mul = (a, k) => a.map((v) => v * k);
const norm = (a) => mul(a, 1 / Math.hypot(...a));
const cross = (a, b) => [
	a[1] * b[2] - a[2] * b[1],
	a[2] * b[0] - a[0] * b[2],
	a[0] * b[1] - a[1] * b[0],
];
function floorPointUnder(cx, cy, y = MAG_Y) {
	// where the ray through a screen point crosses the horizontal plane at height y
	const fw = norm(sub(LOOK, CAM)),
		rt = norm(cross(fw, [0, 1, 0])),
		up = cross(rt, fw);
	const nx = (cx / innerWidth) * 2 - 1,
		ny = -((cy / innerHeight) * 2 - 1);
	const rd = norm(
		add(
			fw,
			mul(
				add(mul(rt, nx * (innerWidth / innerHeight)), mul(up, ny)),
				0.5,
			),
		),
	);
	const t = (y - CAM[1]) / (rd[1] || -1e-3);
	if (t <= 0) return null;
	return add(CAM, mul(rd, Math.min(t, 14)));
}
const pointer = {
	x: innerWidth * 0.7,
	y: innerHeight * 0.4,
	down: false,
	seen: false,
};

// --- scroll story -------------------------------------------------------------------
const sections = [...document.querySelectorAll('[data-scene]')];
let scene = null,
	hovered = null,
	cardClock = 0,
	cardIndex = 0;
const quiet = document.querySelector('#quiet-toggle');
function enter(s) {
	scene = s;
	const d = s.dataset;
	bg.t = hex(d.bg);
	wordCol.t = hex(d.wordcol);
	document.body.style.setProperty('--fg', d.fg);
	document.body.style.setProperty('--bg', d.bg);
	S.word.v = 0; // the word fades in fresh
	drawWord(
		d.word,
		innerWidth > 820 ? Number(d.wx ?? 0) : 0,
		Number(d.wy ?? 0.25),
	);
}
function readStory(dt) {
	const mid = innerHeight * 0.5;
	const now =
		sections.find((s) => {
			const r = s.getBoundingClientRect();
			return r.top <= mid && r.bottom > mid;
		}) ?? sections[0];
	if (now !== scene) enter(now);
	const d = scene.dataset,
		wide = innerWidth > 820;
	S.cx.t = wide ? Number(d.x ?? 0) : 0;
	S.size.t = Number(d.size ?? 1) * (wide ? 1 : 0.8);
	S.calm.t = d.magnet === 'quiet' ? (quiet.checked ? 1 : 0) : 0;
	let target = null;
	if (d.magnet === 'cards') {
		const cards = [...scene.querySelectorAll('.note')];
		cardClock += dt;
		if (!hovered && cardClock > 2.6) {
			cardClock = 0;
			cardIndex = (cardIndex + 1) % cards.length;
		}
		const card = hovered ?? cards[cardIndex];
		cards.forEach((c) => c.classList.toggle('pulled', c === card));
		const r = card.getBoundingClientRect();
		target = floorPointUnder(r.left + r.width / 2, r.top + r.height / 2);
	} else if (d.magnet === 'drip') target = [S.cx.v, -2, 0];
	else
		target = floorPointUnder(
			pointer.seen ? pointer.x : innerWidth * 0.72,
			pointer.seen ? pointer.y : innerHeight * 0.35,
		);
	if (target) [S.mx.t, S.my.t, S.mz.t] = target;
	const holding =
		pointer.down && (d.magnet === 'cursor' || d.magnet === 'quiet');
	S.pull.t = holding ? 1 : d.magnet === 'cards' ? 0.45 : 0;
	S.word.t = 1;
}
document.querySelectorAll('.note').forEach((c) => {
	c.addEventListener('pointerenter', () => (hovered = c));
	c.addEventListener('pointerleave', () => (hovered = null));
});

// --- droplets: torn off by a long pull, or noise dripping away ---------------------
const drops = [];
let heldFor = 0,
	dripClock = 0;
const center = () => [S.cx.v, 0, 0];
function stepDrops(dt) {
	const c = center(),
		m = [S.mx.v, S.my.v, S.mz.v],
		d = scene.dataset;
	const holding = pointer.down && d.magnet === 'cursor';
	for (const p of drops) {
		p.age += dt;
		let acc;
		if (p.noise)
			acc = [p.out[0] * 1.5, 0, p.out[2] * 1.5]; // slides away
		else if (holding)
			acc = mul(sub(m, p.pos), 26); // follows your hand
		else acc = [(c[0] - p.pos[0]) * 3, -12, (c[2] - p.pos[2]) * 3]; // falls, rolls home
		p.vel = mul(
			add(p.vel, mul(acc, dt)),
			Math.exp(-dt * (holding && !p.noise ? 5 : 1.4)),
		);
		p.pos = add(p.pos, mul(p.vel, dt));
		if (p.pos[1] < p.r) {
			p.pos[1] = p.r;
			p.vel[1] *= -0.25;
		} // the floor
		if (p.noise) p.r *= Math.exp(-dt * 0.55);
	}
	for (let i = drops.length - 1; i >= 0; i--) {
		const p = drops[i],
			home = Math.hypot(p.pos[0] - c[0], p.pos[2] - c[2]);
		if (
			(!p.noise && !holding && p.age > 0.4 && home < 0.75 * S.size.v) ||
			p.r < 0.015
		)
			drops.splice(i, 1);
	}
	if (holding) {
		heldFor += dt;
		if (heldFor > 0.75 && !drops.some((p) => !p.noise)) {
			const dir = norm([m[0] - c[0], 0, m[2] - c[2]]);
			drops.push({
				pos: [
					c[0] + dir[0] * 0.4,
					0.45 * S.size.v,
					c[2] + dir[2] * 0.4,
				],
				vel: [0, 2.2, 0],
				r: 0.13 * S.size.v,
				age: 0,
			});
		}
	} else heldFor = 0;
	if (d.magnet === 'drip' && !reduced) {
		dripClock += dt;
		if (dripClock > 0.9) {
			dripClock = 0;
			const a = Math.random() * Math.PI * 2,
				out = [Math.cos(a), 0, Math.sin(a) * 0.6 + 0.4];
			const o = norm(out);
			drops.push({
				pos: add(c, [
					o[0] * 1.05 * S.size.v,
					0.06,
					o[2] * 1.05 * S.size.v,
				]),
				vel: mul(o, 0.4),
				r: 0.09 * S.size.v,
				age: 0,
				noise: true,
				out: o,
			});
		}
	}
	while (drops.length > 4) drops.shift();
}

addEventListener('pointermove', (e) => {
	pointer.x = e.clientX;
	pointer.y = e.clientY;
	pointer.seen = true;
});
addEventListener('pointerdown', (e) => {
	if (e.target.closest('a, button, label, input, .note')) return;
	pointer.x = e.clientX;
	pointer.y = e.clientY;
	pointer.down = true;
	document.documentElement.classList.add('holding');
});
const release = () => {
	pointer.down = false;
	document.documentElement.classList.remove('holding');
};
addEventListener('pointerup', release);
addEventListener('pointercancel', release);

// --- frames, with resolution that backs off if the machine struggles ----------------
let scale = 1,
	slow = 0;
function resize() {
	const dpr = Math.min(devicePixelRatio, 1.5) * scale;
	canvas.width = Math.round(innerWidth * dpr);
	canvas.height = Math.round(innerHeight * dpr);
	gl.viewport(0, 0, canvas.width, canvas.height);
	if (scene) enter(scene);
}
addEventListener('resize', resize);

let last = performance.now();
const t0 = last;
function frame(now) {
	const raw = (now - last) / 1000,
		dt = Math.min(raw, 1 / 30);
	last = now;
	slow = slow * 0.95 + (raw > 0.026 ? 1 : 0) * 0.05;
	if (slow > 0.6 && scale > 0.55) {
		scale *= 0.85;
		slow = 0;
		resize();
	}
	readStory(dt);
	for (const s of Object.values(S)) step(s, dt);
	for (const c of [bg, wordCol])
		c.v = c.v.map((x, i) => x + (c.t[i] - x) * Math.min(1, dt * 4));
	stepDrops(dt);

	gl.uniform2f(U.uRes, canvas.width, canvas.height);
	gl.uniform1f(U.uTime, (now - t0) / 1000);
	gl.uniform3fv(U.uCam, CAM);
	gl.uniform3fv(U.uLook, add(LOOK, [S.cx.v * 0.35, 0, 0]));
	gl.uniform3fv(U.uCenter, center());
	gl.uniform1f(U.uSize, S.size.v);
	gl.uniform3f(U.uMag, S.mx.v, S.my.v, S.mz.v);
	gl.uniform1f(U.uPull, Math.max(0, S.pull.v));
	gl.uniform1f(U.uCalm, Math.min(1, Math.max(0, S.calm.v)));
	gl.uniform4fv(
		U.uDrop,
		[0, 1, 2, 3].flatMap((i) =>
			drops[i] ? [...drops[i].pos, drops[i].r] : [0, 0, 0, 0],
		),
	);
	gl.uniform3fv(U.uBg, bg.v);
	gl.uniform3fv(U.uWordCol, wordCol.v);
	gl.uniform1i(U.uWord, 0);
	gl.uniform1f(U.uWordAmt, Math.min(1, Math.max(0, S.word.v)));
	gl.uniform1f(U.uMotion, reduced ? 0 : 1);
	gl.drawArrays(gl.TRIANGLES, 0, 3);
	requestAnimationFrame(frame);
}
document.fonts.load('900 200px Switzer').finally(() => {
	resize();
	requestAnimationFrame(frame);
});
