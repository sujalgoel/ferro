// Ferro's shader draws the whole scene: a coloured studio with a glossy floor, a big
// word on the back wall, and a ferrofluid puddle whose hexagonal crown of spikes
// rises toward the magnet. The puddle is a height field; the floor mirrors it.
export const vertex = `#version 300 es
layout(location=0) in vec2 a;
out vec2 vP;
void main(){ vP = a; gl_Position = vec4(a, 0., 1.); }`;

export const fragment = `#version 300 es
precision highp float;
in vec2 vP;
out vec4 o;

uniform vec2 uRes;
uniform float uTime;
uniform vec3 uCam, uLook;  // camera position and the point it looks at
uniform vec3 uCenter;      // puddle centre on the floor
uniform float uSize;
uniform vec3 uMag;         // the magnet, in the world
uniform float uPull;       // 0..1, pressed and held
uniform float uCalm;       // 1 = quiet hours, a still mirror
uniform vec4 uDrop[4];     // loose droplets: xyz, radius
uniform vec3 uBg;          // the studio colour
uniform vec3 uWordCol;     // colour of the word on the wall
uniform sampler2D uWord;   // the word, drawn by the page
uniform float uWordAmt;
uniform float uMotion;

const float R = 1.25;      // puddle radius, in puddle units
const float CELL = .17;    // spacing of the spike lattice

float smin(float a, float b, float k){ float h = max(k - abs(a - b), 0.) / k; return min(a, b) - h * h * k * .25; }

// centre of the nearest cell of a hexagonal lattice
vec2 hexCell(vec2 p){
	const vec2 r = vec2(1., 1.7320508);
	vec2 h = r * .5, a = mod(p, r) - h, b = mod(p - h, r) - h;
	return p - (dot(a, a) < dot(b, b) ? a : b);
}

float magnetPower(vec2 c, vec2 m){
	float lift = max(uMag.y - uCenter.y, .3);
	return exp(-dot(c - m, c - m) * (.55 + lift * .25)) * (1.6 / (.7 + lift * .5));
}

// Height of the liquid above the floor at q (puddle units).
float height(vec2 q){
	float r = length(q);
	if (r > R) return -1.;
	float dome = .34 * sqrt(1. - (r * r) / (R * R)) * mix(1., .75, uCalm);
	vec2 m = (uMag.xz - uCenter.xz) / uSize;
	vec2 c = hexCell(q / CELL) * CELL;
	float e = length(q - c) / (CELL * .56);
	float field = magnetPower(c, m) * (.5 + 1.5 * uPull);
	float wob = .015 * uMotion * sin(uTime * 3. + c.x * 9. + c.y * 7.);
	float amp = (.1 + .62 * field + wob) * smoothstep(R * .98, R * .5, length(c)) * (1. - uCalm);
	return dome + amp * pow(max(1. - e, 0.), 1.1);
}

float fluid(vec3 p){
	vec3 q = (p - uCenter) / uSize;
	float h = height(q.xz);
	float d = max(max(q.y - max(h, 0.), length(q.xz) - R), -q.y) * uSize * .32;   // it stops at the floor
	for (int i = 0; i < 4; i++){
		if (uDrop[i].w <= 0.) continue;
		d = smin(d, length(p - uDrop[i].xyz) - uDrop[i].w, .22 * uSize);
	}
	return d;
}

vec3 normalAt(vec3 p){
	vec2 e = vec2(1., -1.) * .0015;
	return normalize(e.xyy * fluid(p + e.xyy) + e.yyx * fluid(p + e.yyx) + e.yxy * fluid(p + e.yxy) + e.xxx * fluid(p + e.xxx));
}

bool march(vec3 ro, vec3 rd, int steps, out float t){
	// only bother inside a box around the puddle and its droplets
	t = 0.;
	for (int i = 0; i < 200; i++){
		if (i >= steps) break;
		float d = fluid(ro + rd * t);
		if (d < .0004 * (1. + t)) return true;
		t += d;
		if (t > 30.) break;
	}
	return false;
}

// What the black mirror reflects: three softboxes overhead, the coloured cove all round.
vec3 studio(vec3 r){
	vec3 c = mix(uBg * .16, uBg * .42, smoothstep(-.3, .25, r.y));   // the room, dimly
	c = mix(c, uBg * .1, smoothstep(.3, 1., r.y));
	float top = smoothstep(.72, .85, r.y) * smoothstep(.2, .1, abs(r.x + .1));
	float left = smoothstep(.08, .0, abs(r.x + .62)) * smoothstep(.0, .3, r.y) * smoothstep(.8, .5, r.y);
	float right = smoothstep(.06, .0, abs(r.x - .7)) * smoothstep(-.05, .2, r.y) * smoothstep(.6, .35, r.y);
	return c + vec3(2.4) * top + vec3(3.) * left + vec3(2.) * right;
}

vec3 shadeFluid(vec3 p, vec3 rd){
	vec3 n = normalAt(p);
	float ndv = max(dot(n, -rd), 0.);
	float F = .05 + .95 * pow(1. - ndv, 5.);
	vec3 col = vec3(.004) + studio(reflect(rd, n)) * mix(.1, .95, F);   // black, with sharp light on every edge
	return col;
}

// The big word sits flat behind the liquid, like a print on the back wall.
float word(vec2 suv){ return texture(uWord, vec2(suv.x, 1. - suv.y)).r * uWordAmt; }

void main(){
	vec2 suv = vP * .5 + .5;
	float aspect = uRes.x / uRes.y;
	vec3 fw = normalize(uLook - uCam), rt = normalize(cross(fw, vec3(0., 1., 0.))), up = cross(rt, fw);
	vec3 ro = uCam, rd = normalize(fw + (vP.x * aspect * rt + vP.y * up) * .5);

	vec3 col = mix(uBg, uWordCol, word(suv));
	float t;
	if (march(ro, rd, 150, t)){
		col = shadeFluid(ro + rd * t, rd);
	} else if (rd.y < 0.) {
		// the floor: glossy, the colour of the room, mirroring the puddle
		float tf = -ro.y / rd.y;
		vec3 fp = ro + rd * tf;
		float far = smoothstep(4., 14., tf);
		vec3 base = mix(mix(uBg * .62, uBg, far), uWordCol * mix(.75, 1., far), word(suv));
		vec3 rr = reflect(rd, vec3(0., 1., 0.));
		float tr;
		float shine = .32 * (1. - far);
		if (march(fp + rr * .002, rr, 70, tr)) base = mix(base, shadeFluid(fp + rr * tr, rr), shine * 1.6);
		float r = length((fp.xz - uCenter.xz) / uSize);
		base *= mix(1., .55, exp(-max(r - R, 0.) * 5.) * smoothstep(R * 1.6, R, r));    // contact shadow
		col = base;
	}
	col = col / (1. + col * .12);
	col = pow(col, vec3(1. / 2.2));   // colours come in linear, the screen wants sRGB
	o = vec4(col, 1.);
}`;
