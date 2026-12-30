/* =====================================================================
   FIREX 3D ENGINE (WebGL 1.0 — zero external dependencies)
   Original 2016 classic blocky sandbox renderer for:
   - Avatar 3D preview & editor
   - Catalog 3D item preview
   - Playable games (Baseplate & user-published games)
   - Firex Studios real-time 3D viewport with raycasting & gizmos
   ===================================================================== */
(function (global) {
  'use strict';

  function hexToRgb(hex) {
    if (!hex || typeof hex !== 'string') return [0.7, 0.7, 0.7];
    var h = hex.replace('#', '');
    if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
    var n = parseInt(h, 16);
    if (isNaN(n)) return [0.7, 0.7, 0.7];
    return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
  }

  // Minimal 4x4 matrix math (column-major)
  var Mat4 = {
    identity: function () {
      return new Float32Array([1,0,0,0, 0,1,0,0, 0,0,1,0, 0,0,0,1]);
    },
    multiply: function (a, b) {
      var o = new Float32Array(16);
      for (var c = 0; c < 4; c++) {
        for (var r = 0; r < 4; r++) {
          o[c*4+r] = a[r]*b[c*4] + a[4+r]*b[c*4+1] + a[8+r]*b[c*4+2] + a[12+r]*b[c*4+3];
        }
      }
      return o;
    },
    perspective: function (fovRad, aspect, near, far) {
      var f = 1.0 / Math.tan(fovRad / 2);
      var nf = 1 / (near - far);
      var o = new Float32Array(16);
      o[0] = f / aspect; o[5] = f;
      o[10] = (far + near) * nf; o[11] = -1;
      o[14] = (2 * far * near) * nf;
      return o;
    },
    lookAt: function (eye, target, up) {
      var zx = eye[0]-target[0], zy = eye[1]-target[1], zz = eye[2]-target[2];
      var zl = Math.hypot(zx, zy, zz) || 1; zx/=zl; zy/=zl; zz/=zl;
      var xx = up[1]*zz - up[2]*zy, xy = up[2]*zx - up[0]*zz, xz = up[0]*zy - up[1]*zx;
      var xl = Math.hypot(xx, xy, xz) || 1; xx/=xl; xy/=xl; xz/=xl;
      var yx = zy*xz - zz*xy, yy = zz*xx - zx*xz, yz = zx*xy - zy*xx;
      return new Float32Array([
        xx, yx, zx, 0,
        xy, yy, zy, 0,
        xz, yz, zz, 0,
        -(xx*eye[0]+xy*eye[1]+xz*eye[2]),
        -(yx*eye[0]+yy*eye[1]+yz*eye[2]),
        -(zx*eye[0]+zy*eye[1]+zz*eye[2]),
        1
      ]);
    },
    composeTRS: function (pos, rotDeg, scale) {
      var rx = rotDeg[0] * Math.PI / 180;
      var ry = rotDeg[1] * Math.PI / 180;
      var rz = rotDeg[2] * Math.PI / 180;
      var cx = Math.cos(rx), sx = Math.sin(rx);
      var cy = Math.cos(ry), sy = Math.sin(ry);
      var cz = Math.cos(rz), sz = Math.sin(rz);
      // Y * X * Z rotation order
      var r00 = cy*cz + sy*sx*sz, r01 = cz*sy*sx - cy*sz, r02 = cx*sy;
      var r10 = cx*sz,            r11 = cx*cz,            r12 = -sx;
      var r20 = cy*sx*sz - cz*sy, r21 = sy*sz + cy*cz*sx, r22 = cx*cy;
      var sxv = scale[0], syv = scale[1], szv = scale[2];
      return new Float32Array([
        r00*sxv, r10*sxv, r20*sxv, 0,
        r01*syv, r11*syv, r21*syv, 0,
        r02*szv, r12*szv, r22*szv, 0,
        pos[0],  pos[1],  pos[2],  1
      ]);
    },
    invert: function (m) {
      var inv = new Float32Array(16);
      inv[0] = m[5]*m[10]*m[15] - m[5]*m[11]*m[14] - m[9]*m[6]*m[15] + m[9]*m[7]*m[14] + m[13]*m[6]*m[11] - m[13]*m[7]*m[10];
      inv[4] = -m[4]*m[10]*m[15] + m[4]*m[11]*m[14] + m[8]*m[6]*m[15] - m[8]*m[7]*m[14] - m[12]*m[6]*m[11] + m[12]*m[7]*m[10];
      inv[8] = m[4]*m[9]*m[15] - m[4]*m[11]*m[13] - m[8]*m[5]*m[15] + m[8]*m[7]*m[13] + m[12]*m[5]*m[11] - m[12]*m[7]*m[9];
      inv[12] = -m[4]*m[9]*m[14] + m[4]*m[10]*m[13] + m[8]*m[5]*m[14] - m[8]*m[6]*m[13] - m[12]*m[5]*m[10] + m[12]*m[6]*m[9];
      inv[1] = -m[1]*m[10]*m[15] + m[1]*m[11]*m[14] + m[9]*m[2]*m[15] - m[9]*m[3]*m[14] - m[13]*m[2]*m[11] + m[13]*m[3]*m[10];
      inv[5] = m[0]*m[10]*m[15] - m[0]*m[11]*m[14] - m[8]*m[2]*m[15] + m[8]*m[3]*m[14] + m[12]*m[2]*m[11] - m[12]*m[3]*m[10];
      inv[9] = -m[0]*m[9]*m[15] + m[0]*m[11]*m[13] - m[8]*m[1]*m[15] + m[8]*m[3]*m[13] - m[12]*m[1]*m[11] + m[12]*m[3]*m[9];
      inv[13] = m[0]*m[9]*m[14] - m[0]*m[10]*m[13] - m[8]*m[1]*m[14] + m[8]*m[2]*m[13] + m[12]*m[1]*m[10] - m[12]*m[2]*m[9];
      inv[2] = m[1]*m[6]*m[15] - m[1]*m[7]*m[14] - m[5]*m[2]*m[15] + m[5]*m[3]*m[14] + m[13]*m[2]*m[7] - m[13]*m[3]*m[6];
      inv[6] = -m[0]*m[6]*m[15] + m[0]*m[7]*m[14] + m[4]*m[2]*m[15] - m[4]*m[3]*m[14] - m[12]*m[2]*m[7] + m[12]*m[3]*m[6];
      inv[10] = m[0]*m[5]*m[15] - m[0]*m[7]*m[13] - m[4]*m[1]*m[15] + m[4]*m[3]*m[13] + m[12]*m[1]*m[7] - m[12]*m[3]*m[5];
      inv[14] = -m[0]*m[5]*m[14] + m[0]*m[6]*m[13] + m[4]*m[1]*m[14] - m[4]*m[2]*m[13] - m[12]*m[1]*m[6] + m[12]*m[2]*m[5];
      inv[3] = -m[1]*m[6]*m[11] + m[1]*m[7]*m[10] + m[5]*m[2]*m[11] - m[5]*m[3]*m[10] - m[9]*m[2]*m[7] + m[9]*m[3]*m[6];
      inv[7] = m[0]*m[6]*m[11] - m[0]*m[7]*m[10] - m[4]*m[2]*m[11] + m[4]*m[3]*m[10] + m[8]*m[2]*m[7] - m[8]*m[3]*m[6];
      inv[11] = -m[0]*m[5]*m[11] + m[0]*m[7]*m[9] + m[4]*m[1]*m[11] - m[4]*m[3]*m[9] - m[8]*m[1]*m[7] + m[8]*m[3]*m[5];
      inv[15] = m[0]*m[5]*m[10] - m[0]*m[6]*m[9] - m[4]*m[1]*m[10] + m[4]*m[2]*m[9] + m[8]*m[1]*m[6] - m[8]*m[2]*m[5];
      var det = m[0]*inv[0] + m[1]*inv[4] + m[2]*inv[8] + m[3]*inv[12];
      if (!det) return Mat4.identity();
      det = 1.0 / det;
      for (var i = 0; i < 16; i++) inv[i] *= det;
      return inv;
    }
  };

  // Procedural geometry builders
  function buildBoxGeo() {
    var p = [
      // +Z front
      -0.5,-0.5, 0.5,  0.5,-0.5, 0.5,  0.5, 0.5, 0.5, -0.5, 0.5, 0.5,
      // -Z back
       0.5,-0.5,-0.5, -0.5,-0.5,-0.5, -0.5, 0.5,-0.5,  0.5, 0.5,-0.5,
      // +Y top
      -0.5, 0.5, 0.5,  0.5, 0.5, 0.5,  0.5, 0.5,-0.5, -0.5, 0.5,-0.5,
      // -Y bottom
      -0.5,-0.5,-0.5,  0.5,-0.5,-0.5,  0.5,-0.5, 0.5, -0.5,-0.5, 0.5,
      // +X right
       0.5,-0.5, 0.5,  0.5,-0.5,-0.5,  0.5, 0.5,-0.5,  0.5, 0.5, 0.5,
      // -X left
      -0.5,-0.5,-0.5, -0.5,-0.5, 0.5, -0.5, 0.5, 0.5, -0.5, 0.5,-0.5
    ];
    var n = [
      0,0,1, 0,0,1, 0,0,1, 0,0,1,
      0,0,-1, 0,0,-1, 0,0,-1, 0,0,-1,
      0,1,0, 0,1,0, 0,1,0, 0,1,0,
      0,-1,0, 0,-1,0, 0,-1,0, 0,-1,0,
      1,0,0, 1,0,0, 1,0,0, 1,0,0,
      -1,0,0, -1,0,0, -1,0,0, -1,0,0
    ];
    var u = [];
    for (var i = 0; i < 6; i++) u.push(0,0, 1,0, 1,1, 0,1);
    var idx = [];
    for (var f = 0; f < 6; f++) {
      var o = f * 4;
      idx.push(o, o+1, o+2, o, o+2, o+3);
    }
    return { pos: new Float32Array(p), norm: new Float32Array(n), uv: new Float32Array(u), idx: new Uint16Array(idx) };
  }

  function buildSphereGeo(seg) {
    seg = seg || 14;
    var p = [], n = [], u = [], idx = [];
    for (var y = 0; y <= seg; y++) {
      var v = y / seg;
      var phi = v * Math.PI;
      for (var x = 0; x <= seg; x++) {
        var h = x / seg;
        var th = h * Math.PI * 2;
        var nx = Math.cos(th) * Math.sin(phi);
        var ny = Math.cos(phi);
        var nz = Math.sin(th) * Math.sin(phi);
        p.push(nx*0.5, ny*0.5, nz*0.5);
        n.push(nx, ny, nz);
        u.push(h, v);
      }
    }
    for (var y2 = 0; y2 < seg; y2++) {
      for (var x2 = 0; x2 < seg; x2++) {
        var a = y2*(seg+1)+x2, b = a+seg+1;
        idx.push(a, b, a+1, b, b+1, a+1);
      }
    }
    return { pos: new Float32Array(p), norm: new Float32Array(n), uv: new Float32Array(u), idx: new Uint16Array(idx) };
  }

  function buildCylinderGeo(seg) {
    seg = seg || 16;
    var p = [], n = [], u = [], idx = [];
    // Sides
    for (var i = 0; i <= seg; i++) {
      var th = (i / seg) * Math.PI * 2;
      var cx = Math.cos(th), cz = Math.sin(th);
      p.push(cx*0.5, -0.5, cz*0.5, cx*0.5, 0.5, cz*0.5);
      n.push(cx, 0, cz, cx, 0, cz);
      u.push(i/seg, 0, i/seg, 1);
    }
    for (var j = 0; j < seg; j++) {
      var a = j*2;
      idx.push(a, a+2, a+1, a+1, a+2, a+3);
    }
    // Top cap
    var topCenter = p.length / 3;
    p.push(0, 0.5, 0); n.push(0, 1, 0); u.push(0.5, 0.5);
    for (var t = 0; t <= seg; t++) {
      var th2 = (t / seg) * Math.PI * 2;
      p.push(Math.cos(th2)*0.5, 0.5, Math.sin(th2)*0.5);
      n.push(0, 1, 0);
      u.push(0.5 + Math.cos(th2)*0.5, 0.5 + Math.sin(th2)*0.5);
    }
    for (var t2 = 0; t2 < seg; t2++) idx.push(topCenter, topCenter+1+t2+1, topCenter+1+t2);
    // Bottom cap
    var botCenter = p.length / 3;
    p.push(0, -0.5, 0); n.push(0, -1, 0); u.push(0.5, 0.5);
    for (var b2 = 0; b2 <= seg; b2++) {
      var th3 = (b2 / seg) * Math.PI * 2;
      p.push(Math.cos(th3)*0.5, -0.5, Math.sin(th3)*0.5);
      n.push(0, -1, 0);
      u.push(0.5 + Math.cos(th3)*0.5, 0.5 + Math.sin(th3)*0.5);
    }
    for (var b3 = 0; b3 < seg; b3++) idx.push(botCenter, botCenter+1+b3, botCenter+1+b3+1);
    return { pos: new Float32Array(p), norm: new Float32Array(n), uv: new Float32Array(u), idx: new Uint16Array(idx) };
  }

  // Classic procedural canvas textures (studs, brick, spawn, smile face, shirt logos)
  function makeTexture(gl, drawFn, size, repeat) {
    var c = document.createElement('canvas');
    c.width = size; c.height = size;
    var ctx = c.getContext('2d');
    drawFn(ctx, size);
    var tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, c);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, repeat ? gl.REPEAT : gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, repeat ? gl.REPEAT : gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.generateMipmap(gl.TEXTURE_2D);
    return tex;
  }

  function createEngine(canvas, opts) {
    opts = opts || {};
    var gl = canvas.getContext('webgl', { antialias: true, preserveDrawingBuffer: true }) ||
             canvas.getContext('experimental-webgl', { antialias: true, preserveDrawingBuffer: true });
    if (!gl) return null;

    var vsSrc = [
      'attribute vec3 aPos;',
      'attribute vec3 aNorm;',
      'attribute vec2 aUv;',
      'uniform mat4 uModel;',
      'uniform mat4 uViewProj;',
      'uniform vec2 uUvScale;',
      'varying vec3 vNorm;',
      'varying vec3 vWorldPos;',
      'varying vec2 vUv;',
      'void main() {',
      '  vec4 wp = uModel * vec4(aPos, 1.0);',
      '  vWorldPos = wp.xyz;',
      '  vNorm = normalize(mat3(uModel) * aNorm);',
      '  vUv = aUv * uUvScale;',
      '  gl_Position = uViewProj * wp;',
      '}'
    ].join('\n');

    var fsSrc = [
      'precision mediump float;',
      'uniform vec3 uColor;',
      'uniform vec3 uSunDir;',
      'uniform vec3 uSunColor;',
      'uniform vec3 uAmbient;',
      'uniform vec3 uFogColor;',
      'uniform float uFogNear;',
      'uniform float uFogFar;',
      'uniform vec3 uCamPos;',
      'uniform sampler2D uTex;',
      'uniform float uUseTex;',
      'uniform float uHighlight;',
      'uniform float uUnlit;',
      'varying vec3 vNorm;',
      'varying vec3 vWorldPos;',
      'varying vec2 vUv;',
      'void main() {',
      '  vec3 base = uColor;',
      '  if (uUseTex > 0.5) {',
      '    vec4 tc = texture2D(uTex, vUv);',
      '    base = mix(base, base * tc.rgb, 1.0);',
      '    if (uUseTex > 1.5) base = mix(base, tc.rgb, tc.a);',
      '  }',
      '  vec3 col = base;',
      '  if (uUnlit < 0.5) {',
      '    float ndl = max(dot(normalize(vNorm), normalize(uSunDir)), 0.0);',
      '    float hemi = vNorm.y * 0.5 + 0.5;',
      '    vec3 light = uAmbient * (0.65 + 0.35 * hemi) + uSunColor * ndl * 0.72;',
      '    col = base * light;',
      '    // Subtle classic plastic specular',
      '    vec3 vd = normalize(uCamPos - vWorldPos);',
      '    vec3 hd = normalize(normalize(uSunDir) + vd);',
      '    float spec = pow(max(dot(normalize(vNorm), hd), 0.0), 28.0) * 0.14;',
      '    col += vec3(spec);',
      '    float dist = length(uCamPos - vWorldPos);',
      '    float fogF = clamp((dist - uFogNear) / max(1.0, uFogFar - uFogNear), 0.0, 1.0);',
      '    col = mix(col, uFogColor, fogF);',
      '  }',
      '  if (uHighlight > 0.5) col = mix(col, vec3(0.35, 0.78, 1.0), 0.32);',
      '  gl_FragColor = vec4(col, 1.0);',
      '}'
    ].join('\n');

    function compile(type, src) {
      var s = gl.createShader(type);
      gl.shaderSource(s, src);
      gl.compileShader(s);
      return s;
    }
    var prog = gl.createProgram();
    gl.attachShader(prog, compile(gl.VERTEX_SHADER, vsSrc));
    gl.attachShader(prog, compile(gl.FRAGMENT_SHADER, fsSrc));
    gl.linkProgram(prog);
    gl.useProgram(prog);

    var loc = {
      aPos: gl.getAttribLocation(prog, 'aPos'),
      aNorm: gl.getAttribLocation(prog, 'aNorm'),
      aUv: gl.getAttribLocation(prog, 'aUv'),
      uModel: gl.getUniformLocation(prog, 'uModel'),
      uViewProj: gl.getUniformLocation(prog, 'uViewProj'),
      uUvScale: gl.getUniformLocation(prog, 'uUvScale'),
      uColor: gl.getUniformLocation(prog, 'uColor'),
      uSunDir: gl.getUniformLocation(prog, 'uSunDir'),
      uSunColor: gl.getUniformLocation(prog, 'uSunColor'),
      uAmbient: gl.getUniformLocation(prog, 'uAmbient'),
      uFogColor: gl.getUniformLocation(prog, 'uFogColor'),
      uFogNear: gl.getUniformLocation(prog, 'uFogNear'),
      uFogFar: gl.getUniformLocation(prog, 'uFogFar'),
      uCamPos: gl.getUniformLocation(prog, 'uCamPos'),
      uTex: gl.getUniformLocation(prog, 'uTex'),
      uUseTex: gl.getUniformLocation(prog, 'uUseTex'),
      uHighlight: gl.getUniformLocation(prog, 'uHighlight'),
      uUnlit: gl.getUniformLocation(prog, 'uUnlit')
    };

    function uploadGeo(g) {
      var vbP = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, vbP); gl.bufferData(gl.ARRAY_BUFFER, g.pos, gl.STATIC_DRAW);
      var vbN = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, vbN); gl.bufferData(gl.ARRAY_BUFFER, g.norm, gl.STATIC_DRAW);
      var vbU = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, vbU); gl.bufferData(gl.ARRAY_BUFFER, g.uv, gl.STATIC_DRAW);
      var ib = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, g.idx, gl.STATIC_DRAW);
      return { vbP: vbP, vbN: vbN, vbU: vbU, ib: ib, count: g.idx.length };
    }

    var geos = {
      box: uploadGeo(buildBoxGeo()),
      sphere: uploadGeo(buildSphereGeo(14)),
      cylinder: uploadGeo(buildCylinderGeo(16))
    };

    // Original procedural classic textures
    var textures = {
      studs: makeTexture(gl, function (ctx, s) {
        ctx.fillStyle = '#EAEAEA'; ctx.fillRect(0, 0, s, s);
        ctx.strokeStyle = 'rgba(0,0,0,0.12)'; ctx.lineWidth = 2;
        ctx.strokeRect(1, 1, s - 2, s - 2);
        // Classic raised stud circle
        var cx = s / 2, cy = s / 2, r = s * 0.28;
        ctx.beginPath(); ctx.arc(cx + 2, cy + 3, r, 0, Math.PI * 2); ctx.fillStyle = 'rgba(0,0,0,0.18)'; ctx.fill();
        ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fillStyle = '#FAFAFA'; ctx.fill();
        ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(0,0,0,0.14)'; ctx.stroke();
        ctx.beginPath(); ctx.arc(cx - r * 0.22, cy - r * 0.22, r * 0.45, 0, Math.PI * 2); ctx.fillStyle = 'rgba(255,255,255,0.5)'; ctx.fill();
      }, 128, true),

      brick: makeTexture(gl, function (ctx, s) {
        ctx.fillStyle = '#CCCCCC'; ctx.fillRect(0, 0, s, s);
        ctx.fillStyle = '#F5F5F5';
        ctx.fillRect(2, 2, s/2 - 4, s/2 - 4);
        ctx.fillRect(s/2 + 2, 2, s/2 - 4, s/2 - 4);
        ctx.fillRect(2, s/2 + 2, s - 4, s/2 - 4);
      }, 128, true),

      spawn: makeTexture(gl, function (ctx, s) {
        ctx.fillStyle = '#E6E9EE'; ctx.fillRect(0, 0, s, s);
        ctx.strokeStyle = '#0074BD'; ctx.lineWidth = 10;
        ctx.strokeRect(12, 12, s - 24, s - 24);
        ctx.beginPath(); ctx.arc(s/2, s/2, s*0.28, 0, Math.PI*2);
        ctx.fillStyle = '#0074BD'; ctx.fill();
        // Original Firex star/cross mark
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(s*0.42, s*0.28, s*0.16, s*0.44);
        ctx.fillRect(s*0.28, s*0.42, s*0.44, s*0.16);
      }, 256, false),

      faceSmile: makeTexture(gl, function (ctx, s) {
        ctx.clearRect(0, 0, s, s);
        // Eyes
        ctx.fillStyle = '#181818';
        ctx.beginPath(); ctx.ellipse(s*0.33, s*0.38, s*0.065, s*0.095, 0, 0, Math.PI*2); ctx.fill();
        ctx.beginPath(); ctx.ellipse(s*0.67, s*0.38, s*0.065, s*0.095, 0, 0, Math.PI*2); ctx.fill();
        // Eye highlights
        ctx.fillStyle = '#FFFFFF';
        ctx.beginPath(); ctx.arc(s*0.31, s*0.35, s*0.02, 0, Math.PI*2); ctx.fill();
        ctx.beginPath(); ctx.arc(s*0.65, s*0.35, s*0.02, 0, Math.PI*2); ctx.fill();
        // Classic friendly smile
        ctx.strokeStyle = '#181818'; ctx.lineWidth = s*0.055; ctx.lineCap = 'round';
        ctx.beginPath(); ctx.arc(s*0.5, s*0.49, s*0.21, 0.2*Math.PI, 0.8*Math.PI); ctx.stroke();
      }, 256, false),

      shirtLogo: makeTexture(gl, function (ctx, s) {
        ctx.clearRect(0, 0, s, s);
        ctx.fillStyle = '#FFFFFF';
        ctx.font = 'bold 92px Segoe UI, Arial, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('F', s*0.5, s*0.46);
        ctx.fillStyle = '#5CE1E6';
        ctx.fillRect(s*0.30, s*0.70, s*0.40, s*0.08);
      }, 256, false)
    };

    var currentLighting = {
      skyTop: '#4FA8F5',
      skyHorizon: '#CDE9FF',
      ambient: '#B8CCE0',
      sunColor: '#FFF8E7',
      sunDirection: [0.55, 0.9, 0.42],
      fogNear: 90,
      fogFar: 260
    };

    var viewProj = Mat4.identity();
    var camPos = [0, 8, 16];

    function resize() {
      var dpr = Math.min(window.devicePixelRatio || 1, 2);
      var w = Math.max(1, Math.floor(canvas.clientWidth * dpr));
      var h = Math.max(1, Math.floor(canvas.clientHeight * dpr));
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
      gl.viewport(0, 0, canvas.width, canvas.height);
    }

    function beginFrame(eye, target, lighting, fovDeg) {
      resize();
      if (lighting) currentLighting = Object.assign({}, currentLighting, lighting);
      var skyRgb = hexToRgb(currentLighting.skyHorizon || '#B8DCFA');
      gl.clearColor(skyRgb[0], skyRgb[1], skyRgb[2], 1.0);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.enable(gl.DEPTH_TEST);
      gl.enable(gl.CULL_FACE);

      camPos = eye;
      var aspect = canvas.width / Math.max(1, canvas.height);
      var proj = Mat4.perspective((fovDeg || 58) * Math.PI / 180, aspect, 0.15, 450);
      var view = Mat4.lookAt(eye, target, [0, 1, 0]);
      viewProj = Mat4.multiply(proj, view);

      gl.useProgram(prog);
      gl.uniformMatrix4fv(loc.uViewProj, false, viewProj);
      gl.uniform3fv(loc.uSunDir, new Float32Array(currentLighting.sunDirection || [0.55, 0.9, 0.42]));
      gl.uniform3fv(loc.uSunColor, new Float32Array(hexToRgb(currentLighting.sunColor || '#FFF8E7')));
      gl.uniform3fv(loc.uAmbient, new Float32Array(hexToRgb(currentLighting.ambient || '#B8CCE0')));
      gl.uniform3fv(loc.uFogColor, new Float32Array(skyRgb));
      gl.uniform1f(loc.uFogNear, currentLighting.fogNear || 90);
      gl.uniform1f(loc.uFogFar, currentLighting.fogFar || 260);
      gl.uniform3fv(loc.uCamPos, new Float32Array(camPos));
    }

    function drawMesh(shape, model, colorHex, optsM) {
      optsM = optsM || {};
      var g = geos[shape] || geos.box;
      gl.bindBuffer(gl.ARRAY_BUFFER, g.vbP);
      gl.enableVertexAttribArray(loc.aPos);
      gl.vertexAttribPointer(loc.aPos, 3, gl.FLOAT, false, 0, 0);

      gl.bindBuffer(gl.ARRAY_BUFFER, g.vbN);
      gl.enableVertexAttribArray(loc.aNorm);
      gl.vertexAttribPointer(loc.aNorm, 3, gl.FLOAT, false, 0, 0);

      gl.bindBuffer(gl.ARRAY_BUFFER, g.vbU);
      gl.enableVertexAttribArray(loc.aUv);
      gl.vertexAttribPointer(loc.aUv, 2, gl.FLOAT, false, 0, 0);

      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, g.ib);

      gl.uniformMatrix4fv(loc.uModel, false, model);
      gl.uniform3fv(loc.uColor, new Float32Array(hexToRgb(colorHex)));
      gl.uniform2fv(loc.uUvScale, new Float32Array(optsM.uvScale || [1, 1]));
      gl.uniform1f(loc.uHighlight, optsM.highlight ? 1.0 : 0.0);
      gl.uniform1f(loc.uUnlit, optsM.unlit ? 1.0 : 0.0);

      if (optsM.tex && textures[optsM.tex]) {
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, textures[optsM.tex]);
        gl.uniform1i(loc.uTex, 0);
        gl.uniform1f(loc.uUseTex, optsM.decal ? 2.0 : 1.0);
      } else {
        gl.uniform1f(loc.uUseTex, 0.0);
      }

      gl.drawElements(gl.TRIANGLES, g.count, gl.UNSIGNED_SHORT, 0);
    }

    function drawObject(obj, isSelected) {
      if (obj.visible === false) return;
      var pos = obj.position || [0, 0, 0];
      var rot = obj.rotation || [0, 0, 0];
      var sc = obj.scale || [2, 2, 2];
      var m = Mat4.composeTRS(pos, rot, sc);
      var mat = obj.material || 'plastic';
      var tex = null, uvScale = [1, 1];
      if (mat === 'studs') {
        tex = 'studs';
        uvScale = [Math.max(1, Math.round(sc[0] / 2)), Math.max(1, Math.round(sc[2] / 2))];
      } else if (mat === 'brick') {
        tex = 'brick';
        uvScale = [Math.max(1, Math.round(sc[0] / 3)), Math.max(1, Math.round(sc[1] / 3))];
      } else if (mat === 'spawn' || obj.type === 'spawn') {
        tex = 'spawn';
      }
      drawMesh(obj.shape || 'box', m, obj.color || '#A0A0A0', {
        tex: tex,
        uvScale: uvScale,
        highlight: !!isSelected
      });
    }

    // Classic 2016 Blocky Firex Avatar (with real equipped catalog items!)
    function drawAvatar(avatarCfg, worldPos, yawRad, animPhase, animState) {
      var av = avatarCfg || {};
      var eq = av.equippedItems || [];
      var has = function (id) { return eq.indexOf(id) >= 0; };

      var headCol = av.headColor || '#F5CD30';
      var torsoCol = av.torsoColor || '#0074BD';
      if (has('shirt-red-firex')) torsoCol = '#C4281C';
      else if (has('shirt-blue-firex')) torsoCol = '#0074BD';
      var lArmCol = av.leftArmColor || '#F5CD30';
      var rArmCol = av.rightArmColor || '#F5CD30';
      var lLegCol = av.leftLegColor || '#4B974B';
      var rLegCol = av.rightLegColor || '#4B974B';
      if (has('pants-classic-dark')) { lLegCol = '#2B3A4A'; rLegCol = '#2B3A4A'; }

      var swing = 0, bob = 0, armRaise = 0;
      if (animState === 'walk') {
        swing = Math.sin(animPhase * 9.5) * 34;
        bob = Math.abs(Math.sin(animPhase * 9.5)) * 0.1;
      } else if (animState === 'jump') {
        swing = 18;
        armRaise = -140;
      } else {
        bob = Math.sin(animPhase * 2.2) * 0.03;
      }

      var yawDeg = yawRad * 180 / Math.PI;
      var root = Mat4.composeTRS([worldPos[0], worldPos[1] + bob, worldPos[2]], [0, yawDeg, 0], [1, 1, 1]);

      function part(px, py, pz, sx, sy, sz, rx, ry, rz, color, shape, opt) {
        var local = Mat4.composeTRS([px, py, pz], [rx||0, ry||0, rz||0], [sx, sy, sz]);
        drawMesh(shape || 'box', Mat4.multiply(root, local), color, opt);
      }

      // Legs (pivot around hip y=2.0)
      var lRad = swing * Math.PI / 180;
      var rRad = -swing * Math.PI / 180;
      part(-0.5, 1.0 + Math.cos(lRad)*0.0 - Math.abs(Math.sin(lRad))*0.06, Math.sin(lRad)*0.5, 0.96, 2.0, 0.96, swing, 0, 0, lLegCol, 'box');
      part( 0.5, 1.0 + Math.abs(Math.sin(rRad))*0.06, Math.sin(rRad)*0.5, 0.96, 2.0, 0.96, -swing, 0, 0, rLegCol, 'box');

      // Torso
      part(0, 3.0, 0, 2.0, 2.0, 1.0, 0, 0, 0, torsoCol, 'box');
      // Shirt decal on front if wearing Firex shirt
      if (has('shirt-blue-firex') || has('shirt-red-firex')) {
        part(0, 3.05, 0.515, 1.25, 1.25, 0.02, 0, 0, 0, torsoCol, 'box', { tex: 'shirtLogo', decal: true });
      }

      // Arms
      var armRxL = armRaise ? armRaise : -swing;
      var armRxR = armRaise ? armRaise : swing;
      part(-1.5, 3.0 + (armRaise ? 0.4 : 0), Math.sin(armRxL * Math.PI / 180) * 0.45, 0.94, 2.0, 0.94, armRxL, 0, 0, lArmCol, 'box');
      part( 1.5, 3.0 + (armRaise ? 0.4 : 0), Math.sin(armRxR * Math.PI / 180) * 0.45, 0.94, 2.0, 0.94, armRxR, 0, 0, rArmCol, 'box');

      // Head (classic rounded cylinder-block)
      part(0, 4.6, 0, 1.22, 1.2, 1.22, 0, 0, 0, headCol, 'box');

      // Face decal
      part(0, 4.6, 0.62, 1.02, 1.02, 0.02, 0, 0, 0, headCol, 'box', { tex: 'faceSmile', decal: true });

      // Equipped Accessories & Hats
      if (has('hair-classic')) {
        part(0, 5.26, -0.02, 1.38, 0.36, 1.36, 0, 0, 0, '#4A3121', 'box');
        part(0, 5.05, -0.58, 1.36, 0.72, 0.28, 0, 0, 0, '#4A3121', 'box');
        part(-0.62, 4.92, -0.1, 0.22, 0.62, 1.0, 0, 0, 0, '#4A3121', 'box');
        part( 0.62, 4.92, -0.1, 0.22, 0.62, 1.0, 0, 0, 0, '#4A3121', 'box');
        part( 0.28, 5.42, 0.22, 0.62, 0.22, 0.72, 12, 0, -10, '#5B3D29', 'box');
      }
      if (has('hat-classic-cap')) {
        part(0, 5.34, -0.02, 1.34, 0.52, 1.32, 0, 0, 0, '#0074BD', 'box');
        part(0, 5.14, 0.68, 1.3, 0.14, 0.74, 6, 0, 0, '#00568F', 'box');
        part(0, 5.38, 0.65, 0.34, 0.22, 0.08, 0, 0, 0, '#FFFFFF', 'box');
      }
      if (has('hat-builder-hardhat')) {
        part(0, 5.38, 0, 1.5, 0.56, 1.5, 0, 0, 0, '#F5CD30', 'sphere');
        part(0, 5.16, 0.12, 1.56, 0.12, 1.72, 0, 0, 0, '#E0B81E', 'cylinder');
        part(0, 5.58, 0, 0.34, 0.34, 1.38, 0, 0, 0, '#FFE066', 'box');
      }
      if (has('acc-simple-shades')) {
        part(-0.28, 4.74, 0.65, 0.42, 0.26, 0.08, 0, 0, 0, '#14181D', 'box');
        part( 0.28, 4.74, 0.65, 0.42, 0.26, 0.08, 0, 0, 0, '#14181D', 'box');
        part( 0.0,  4.76, 0.65, 0.18, 0.07, 0.07, 0, 0, 0, '#2B3138', 'box');
      }
      if (has('acc-classic-scarf')) {
        part(0, 4.02, 0, 1.52, 0.28, 1.24, 0, 0, 0, '#2FA4F4', 'box');
        part(0.45, 3.55, 0.56, 0.36, 0.85, 0.14, 0, 0, -6, '#1C85CF', 'box');
      }
      if (has('acc-simple-backpack')) {
        part(0, 3.05, -0.78, 1.48, 1.62, 0.56, 0, 0, 0, '#52606D', 'box');
        part(0, 2.75, -1.08, 1.12, 0.72, 0.18, 0, 0, 0, '#3C4856', 'box');
      }
    }

    // Raycast against scene objects (AABB) for Firex Studios viewport selection
    function pickObject(clientX, clientY, objects) {
      var rect = canvas.getBoundingClientRect();
      var ndcX = ((clientX - rect.left) / rect.width) * 2 - 1;
      var ndcY = -(((clientY - rect.top) / rect.height) * 2 - 1);
      var invVP = Mat4.invert(viewProj);

      function unproj(z) {
        var x = invVP[0]*ndcX + invVP[4]*ndcY + invVP[8]*z + invVP[12];
        var y = invVP[1]*ndcX + invVP[5]*ndcY + invVP[9]*z + invVP[13];
        var w = invVP[3]*ndcX + invVP[7]*ndcY + invVP[11]*z + invVP[15];
        var zz = invVP[2]*ndcX + invVP[6]*ndcY + invVP[10]*z + invVP[14];
        return [x/w, y/w, zz/w];
      }
      var pNear = unproj(-1), pFar = unproj(1);
      var dir = [pFar[0]-pNear[0], pFar[1]-pNear[1], pFar[2]-pNear[2]];
      var len = Math.hypot(dir[0], dir[1], dir[2]) || 1;
      dir = [dir[0]/len, dir[1]/len, dir[2]/len];

      var best = null, bestT = 1e9;
      for (var i = 0; i < objects.length; i++) {
        var o = objects[i];
        if (o.visible === false) continue;
        var pos = o.position || [0,0,0], sc = o.scale || [2,2,2];
        var min = [pos[0]-sc[0]/2, pos[1]-sc[1]/2, pos[2]-sc[2]/2];
        var max = [pos[0]+sc[0]/2, pos[1]+sc[1]/2, pos[2]+sc[2]/2];
        var tmin = -1e9, tmax = 1e9;
        for (var a = 0; a < 3; a++) {
          if (Math.abs(dir[a]) < 1e-6) {
            if (pNear[a] < min[a] || pNear[a] > max[a]) { tmin = 1e9; break; }
          } else {
            var t1 = (min[a] - pNear[a]) / dir[a];
            var t2 = (max[a] - pNear[a]) / dir[a];
            if (t1 > t2) { var tmp = t1; t1 = t2; t2 = tmp; }
            tmin = Math.max(tmin, t1);
            tmax = Math.min(tmax, t2);
            if (tmin > tmax) { tmin = 1e9; break; }
          }
        }
        if (tmin > 0 && tmin < bestT) {
          bestT = tmin;
          best = o;
        }
      }
      return best;
    }

    function drawGizmo(obj, mode) {
      if (!obj || !mode || mode === 'select') return;
      var p = obj.position || [0, 0, 0];
      var sc = obj.scale || [2, 2, 2];
      var L = Math.max(3.5, Math.max(sc[0], sc[1], sc[2]) * 0.75);
      // Unlit axis handles (X red, Y green, Z blue)
      gl.disable(gl.DEPTH_TEST);
      drawMesh('box', Mat4.composeTRS([p[0] + L/2, p[1], p[2]], [0,0,0], [L, 0.22, 0.22]), '#E03E36', { unlit: true });
      drawMesh('box', Mat4.composeTRS([p[0], p[1] + L/2, p[2]], [0,0,0], [0.22, L, 0.22]), '#02B757', { unlit: true });
      drawMesh('box', Mat4.composeTRS([p[0], p[1], p[2] + L/2], [0,0,0], [0.22, 0.22, L]), '#2FA4F4', { unlit: true });
      gl.enable(gl.DEPTH_TEST);
    }

    function projectToScreen(worldPos) {
      var x = viewProj[0]*worldPos[0] + viewProj[4]*worldPos[1] + viewProj[8]*worldPos[2] + viewProj[12];
      var y = viewProj[1]*worldPos[0] + viewProj[5]*worldPos[1] + viewProj[9]*worldPos[2] + viewProj[13];
      var w = viewProj[3]*worldPos[0] + viewProj[7]*worldPos[1] + viewProj[11]*worldPos[2] + viewProj[15];
      if (w <= 0.1) return null;
      return {
        x: ((x / w) * 0.5 + 0.5) * canvas.clientWidth,
        y: (-(y / w) * 0.5 + 0.5) * canvas.clientHeight
      };
    }

    return {
      gl: gl,
      Mat4: Mat4,
      beginFrame: beginFrame,
      drawMesh: drawMesh,
      drawObject: drawObject,
      drawAvatar: drawAvatar,
      drawGizmo: drawGizmo,
      pickObject: pickObject,
      projectToScreen: projectToScreen,
      captureThumbnail: function () {
        try { return canvas.toDataURL('image/png'); } catch (e) { return ''; }
      }
    };
  }

  // Convenience helper to render a crisp 3D avatar preview on any canvas
  function createAvatarViewer(canvas, getConfigFn) {
    var engine = createEngine(canvas);
    if (!engine) return null;
    var yaw = 0.35, pitch = 0.15, dist = 9.2;
    var dragging = false, lastX = 0, lastY = 0;
    var autoSpin = false;
    var raf = 0, t = 0;

    canvas.addEventListener('mousedown', function (e) { dragging = true; lastX = e.clientX; lastY = e.clientY; autoSpin = false; });
    window.addEventListener('mouseup', function () { dragging = false; });
    window.addEventListener('mousemove', function (e) {
      if (!dragging) return;
      yaw -= (e.clientX - lastX) * 0.014;
      pitch = Math.max(-0.5, Math.min(0.8, pitch + (e.clientY - lastY) * 0.01));
      lastX = e.clientX; lastY = e.clientY;
    });
    canvas.addEventListener('wheel', function (e) {
      e.preventDefault();
      dist = Math.max(4.5, Math.min(18, dist + e.deltaY * 0.008));
    }, { passive: false });

    function loop() {
      t += 0.016;
      if (autoSpin) yaw += 0.01;
      var eye = [
        Math.sin(yaw) * Math.cos(pitch) * dist,
        3.1 + Math.sin(pitch) * dist,
        Math.cos(yaw) * Math.cos(pitch) * dist
      ];
      engine.beginFrame(eye, [0, 3.0, 0], {
        skyHorizon: '#DCEAF7',
        ambient: '#CFDCE8',
        sunColor: '#FFFFFF',
        sunDirection: [0.5, 0.8, 0.6],
        fogNear: 50,
        fogFar: 120
      }, 40);
      // Floor pedestal disc
      engine.drawMesh('cylinder', Mat4.composeTRS([0, -0.2, 0], [0,0,0], [4.2, 0.4, 4.2]), '#B9CBE0', { tex: 'studs', uvScale: [2,2] });
      engine.drawAvatar(getConfigFn(), [0, 0, 0], 0, t, 'idle');
      raf = requestAnimationFrame(loop);
    }
    loop();

    return {
      setViewFront: function () { yaw = 0; pitch = 0.08; dist = 9.0; autoSpin = false; },
      setViewBack: function () { yaw = Math.PI; pitch = 0.08; dist = 9.0; autoSpin = false; },
      zoomIn: function () { dist = Math.max(4.5, dist - 1.5); },
      zoomOut: function () { dist = Math.min(18, dist + 1.5); },
      setAutoSpin: function (v) { autoSpin = v; },
      capture: function () { return engine.captureThumbnail(); },
      destroy: function () { cancelAnimationFrame(raf); }
    };
  }

  // Render a single catalog item or static thumbnail snapshot
  function renderItemThumbnail(canvas, item) {
    var engine = createEngine(canvas);
    if (!engine) return;
    var eye = [3.6, 5.2, 4.2];
    engine.beginFrame(eye, [0, 4.4, 0], {
      skyHorizon: '#F2F5F8',
      ambient: '#D8E0E8',
      sunColor: '#FFFFFF',
      sunDirection: [0.6, 0.8, 0.5],
      fogNear: 40,
      fogFar: 100
    }, 36);
    var cfg = {
      headColor: '#D5DCE4',
      torsoColor: '#D5DCE4',
      leftArmColor: '#D5DCE4',
      rightArmColor: '#D5DCE4',
      leftLegColor: '#D5DCE4',
      rightLegColor: '#D5DCE4',
      equippedItems: [item.id]
    };
    if (item.category === 'shirts' || item.category === 'pants') {
      engine.beginFrame([4.2, 4.2, 7.6], [0, 2.7, 0], {
        skyHorizon: '#F2F5F8', ambient: '#D8E0E8', sunColor: '#FFFFFF', sunDirection: [0.6, 0.8, 0.5], fogNear: 40, fogFar: 100
      }, 38);
    }
    engine.drawAvatar(cfg, [0, 0, 0], 0, 0, 'idle');
  }

  global.Firex3D = {
    createEngine: createEngine,
    createAvatarViewer: createAvatarViewer,
    renderItemThumbnail: renderItemThumbnail,
    Mat4: Mat4
  };
})(window);
