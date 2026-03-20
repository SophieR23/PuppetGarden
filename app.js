const cameraButton = document.getElementById("cameraButton");
const releaseButton = document.getElementById("releaseButton");
const statusText = document.getElementById("statusText");
const caughtCount = document.getElementById("caughtCount");
const releasedCount = document.getElementById("releasedCount");
const motionStrength = document.getElementById("motionStrength");
const stage = document.getElementById("stage");
const puppet = document.getElementById("puppet");
const leftArm = document.getElementById("leftArm");
const netArm = document.getElementById("netArm");
const leftForearm = document.getElementById("leftForearm");
const rightForearm = document.getElementById("rightForearm");
const net = document.querySelector(".net");
const jarGlow = document.getElementById("jarGlow");

const hiddenCanvas = document.createElement("canvas");
hiddenCanvas.width = 320;
hiddenCanvas.height = 240;
const hiddenContext = hiddenCanvas.getContext("2d", { willReadFrequently: true });
const motionCanvas = document.createElement("canvas");
motionCanvas.width = 320;
motionCanvas.height = 240;
const motionContext = motionCanvas.getContext("2d", { willReadFrequently: true });
const camera = document.createElement("video");
camera.autoplay = true;
camera.playsInline = true;
camera.muted = true;

const state = {
  animationFrame: null,
  caught: 0,
  released: 0,
  fireflies: [],
  stream: null,
  targetX: 0.24,
  targetY: 0.58,
  currentX: 0.24,
  currentY: 0.58,
  motionScore: 0,
  previousFrame: null,
  releaseInFlight: false,
  swingPhase: 0,
  actionBoost: 0,
  autoReleasePending: false,
};

function setStatus(message) {
  statusText.textContent = message;
}

function clamp(value, min, max) {
  return Math.min(Math.max(value, min), max);
}

function randomRange(min, max) {
  return min + Math.random() * (max - min);
}

function createFirefly(index) {
  const element = document.createElement("div");
  element.className = "firefly";
  stage.appendChild(element);

  const firefly = {
    id: `firefly-${index}-${Date.now()}`,
    element,
    x: randomRange(0.12, 0.88),
    y: randomRange(0.15, 0.78),
    velocityX: randomRange(-0.0018, 0.0018),
    velocityY: randomRange(-0.0012, 0.0012),
    phase: Math.random() * Math.PI * 2,
    state: "free",
    captureProgress: 0,
    releaseTTL: 0,
  };

  updateFireflyPosition(firefly);
  return firefly;
}

function updateFireflyPosition(firefly) {
  firefly.element.style.left = `${firefly.x * 100}%`;
  firefly.element.style.top = `${firefly.y * 100}%`;
}

function seedFireflies(count = 42) {
  state.fireflies.forEach((firefly) => firefly.element.remove());
  state.fireflies = Array.from({ length: count }, (_, index) => createFirefly(index));
}

function getNetPoint() {
  const stageRect = stage.getBoundingClientRect();
  const netRect = net.getBoundingClientRect();

  return {
    x: clamp((netRect.left + netRect.width * 0.5 - stageRect.left) / stageRect.width, 0.02, 0.98),
    y: clamp((netRect.top + netRect.height * 0.5 - stageRect.top) / stageRect.height, 0.02, 0.98),
  };
}

function movePuppet() {
  const deltaX = state.targetX - state.currentX;
  const deltaY = state.targetY - state.currentY;
  state.currentX += (state.targetX - state.currentX) * 0.14;
  state.currentY += (state.targetY - state.currentY) * 0.14;
  puppet.style.left = `${state.currentX * 100}%`;
  puppet.style.top = `${state.currentY * 100}%`;

  const movementEnergy = clamp(Math.hypot(deltaX, deltaY) * 180, 0, 0.7);
  const motionEnergy = clamp(state.motionScore / 40, 0, 0.9);
  state.swingPhase += 0.08 + movementEnergy * 0.1 + motionEnergy * 0.03;
  state.actionBoost *= 0.82;

  const sway = Math.sin(state.swingPhase);
  const reachLift = clamp((0.48 - state.currentY) * 220, 0, 1);
  const rightShoulder =
    -62 -
    state.currentX * 6 -
    reachLift * 34 +
    sway * (3 + motionEnergy * 1.5) -
    state.actionBoost * 8;
  const rightElbow =
    34 +
    reachLift * 26 +
    Math.cos(state.swingPhase * 0.8) * 2 +
    state.actionBoost * 8;
  const leftShoulder =
    -34 +
    state.currentX * 6 -
    reachLift * 24 +
    sway * 2.5 -
    state.actionBoost * 3;
  const leftElbow =
    28 + reachLift * 16 + Math.sin(state.swingPhase * 0.75) * 1.5 + state.actionBoost * 4;

  leftArm.style.transform = `rotate(${leftShoulder}deg)`;
  leftForearm.style.transform = `rotate(${leftElbow}deg)`;
  netArm.style.transform = `rotate(${rightShoulder}deg)`;
  rightForearm.style.transform = `rotate(${rightElbow}deg)`;
  puppet.style.marginTop = `${Math.sin(state.swingPhase * 0.9) * (1.5 + movementEnergy)}px`;
}

function updateMotionLabel(score) {
  if (score < 8) {
    motionStrength.textContent = "Idle";
  } else if (score < 20) {
    motionStrength.textContent = "Soft";
  } else if (score < 40) {
    motionStrength.textContent = "Active";
  } else {
    motionStrength.textContent = "Wild";
  }
}

function detectMotion() {
  if (camera.readyState < 2) {
    return;
  }

  hiddenContext.drawImage(camera, 0, 0, hiddenCanvas.width, hiddenCanvas.height);
  const frame = hiddenContext.getImageData(0, 0, hiddenCanvas.width, hiddenCanvas.height);
  const current = frame.data;

  if (!state.previousFrame) {
    state.previousFrame = new Uint8ClampedArray(current);
    motionContext.putImageData(frame, 0, 0);
    return;
  }

  const diff = motionContext.createImageData(frame.width, frame.height);
  const diffPixels = diff.data;

  let totalMotion = 0;
  let weightedX = 0;
  let weightedY = 0;

  for (let y = 0; y < frame.height; y += 4) {
    for (let x = 0; x < frame.width; x += 4) {
      const index = (y * frame.width + x) * 4;
      const dr = Math.abs(current[index] - state.previousFrame[index]);
      const dg = Math.abs(current[index + 1] - state.previousFrame[index + 1]);
      const db = Math.abs(current[index + 2] - state.previousFrame[index + 2]);
      const magnitude = dr + dg + db;
      const visible = magnitude > 55 ? 255 : 0;

      diffPixels[index] = visible;
      diffPixels[index + 1] = visible * 0.9;
      diffPixels[index + 2] = 90;
      diffPixels[index + 3] = 255;

      if (magnitude > 85) {
        totalMotion += magnitude;
        weightedX += x * magnitude;
        weightedY += y * magnitude;
      }
    }
  }

  motionContext.putImageData(diff, 0, 0);
  state.previousFrame = new Uint8ClampedArray(current);

  const normalizedScore = Math.round(totalMotion / 1500);
  state.motionScore = normalizedScore;
  updateMotionLabel(normalizedScore);

  if (totalMotion > 0) {
    const centroidX = weightedX / totalMotion;
    const centroidY = weightedY / totalMotion;

    state.targetX = clamp(1 - centroidX / frame.width, 0.12, 0.88);
    state.targetY = clamp(centroidY / frame.height, 0.18, 0.82);
  }
}

function catchNearbyFireflies() {
  const caughtNow = [];
  const netPoint = getNetPoint();

  state.fireflies.forEach((firefly) => {
    if (firefly.state !== "free") {
      return;
    }

    const dx = firefly.x - netPoint.x;
    const dy = firefly.y - netPoint.y;
    const distance = Math.hypot(dx, dy);
    const motionBoost = state.motionScore > 10 ? 0.05 : 0.02;

    if (distance < 0.11 + motionBoost) {
      firefly.state = "to-net";
      firefly.captureProgress = 0;
      firefly.netOffsetX = randomRange(-0.018, 0.018);
      firefly.netOffsetY = randomRange(-0.018, 0.018);
      state.actionBoost = 1;
      caughtNow.push(firefly);
    }
  });

  if (caughtNow.length > 0) {
    state.caught += caughtNow.length;
    caughtCount.textContent = String(state.caught);
    releaseButton.disabled = false;
    setStatus(
      `${caughtNow.length} firefl${caughtNow.length === 1 ? "y darts" : "ies dart"} into the net.`
    );
  }

  const allCaptured = state.fireflies.every((firefly) => firefly.state !== "free");
  if (allCaptured && !state.releaseInFlight && !state.autoReleasePending) {
    state.autoReleasePending = true;
    setStatus("She caught them all. The net glows while she holds the fireflies for 30 seconds.");
    window.setTimeout(() => {
      releaseCaughtFireflies(true);
    }, 30000);
  }
}

function animateFireflies(timestamp) {
  movePuppet();
  const netPoint = getNetPoint();

  state.fireflies.forEach((firefly, index) => {
    if (firefly.state === "free") {
      const driftX = Math.sin(timestamp * 0.0012 + firefly.phase) * 0.0008;
      const driftY = Math.cos(timestamp * 0.001 + firefly.phase * 1.4) * 0.0006;
      firefly.x += firefly.velocityX + driftX;
      firefly.y += firefly.velocityY + driftY;

      if (firefly.x < 0.04 || firefly.x > 0.96) {
        firefly.velocityX *= -1;
      }
      if (firefly.y < 0.08 || firefly.y > 0.84) {
        firefly.velocityY *= -1;
      }

      firefly.x = clamp(firefly.x, 0.04, 0.96);
      firefly.y = clamp(firefly.y, 0.08, 0.84);
      firefly.element.style.opacity = "1";
      firefly.element.style.transform = `scale(${0.9 + Math.sin(timestamp * 0.004 + index) * 0.16})`;
    } else if (firefly.state === "to-net") {
      firefly.captureProgress = clamp(firefly.captureProgress + 0.09, 0, 1);
      const targetX = netPoint.x + firefly.netOffsetX;
      const targetY = netPoint.y + firefly.netOffsetY;
      firefly.x += (targetX - firefly.x) * 0.28;
      firefly.y += (targetY - firefly.y) * 0.28;
      firefly.element.style.opacity = `${1 - firefly.captureProgress * 0.65}`;
      firefly.element.style.transform = `scale(${1 - firefly.captureProgress * 0.3})`;

      if (firefly.captureProgress >= 1) {
        firefly.state = "stored";
        firefly.x = targetX;
        firefly.y = targetY;
        firefly.element.style.opacity = "0.08";
      }
    } else if (firefly.state === "stored") {
      firefly.x = netPoint.x + firefly.netOffsetX;
      firefly.y = netPoint.y + firefly.netOffsetY;
      firefly.element.style.opacity = "0.08";
      firefly.element.style.transform = "scale(0.72)";
    } else if (firefly.state === "releasing") {
      firefly.releaseTTL -= 1;
      firefly.x += firefly.velocityX;
      firefly.y += firefly.velocityY;
      firefly.velocityY -= 0.00004;
      firefly.element.style.opacity = "1";
      firefly.element.style.transform = `scale(${0.9 + Math.sin(timestamp * 0.006 + index) * 0.18})`;

      if (firefly.releaseTTL <= 0) {
        firefly.state = "free";
      }
    }

    updateFireflyPosition(firefly);
  });

  catchNearbyFireflies();
  detectMotion();
  state.animationFrame = requestAnimationFrame(animateFireflies);
}

async function startCamera() {
  try {
    if (state.stream) {
      return;
    }

    setStatus("Requesting webcam access...");
    const stream = await navigator.mediaDevices.getUserMedia({
      video: { width: 320, height: 240, facingMode: "user" },
      audio: false,
    });

    state.stream = stream;
    camera.srcObject = stream;
    cameraButton.disabled = true;
    setStatus("Move in front of the camera to guide the puppet toward the fireflies.");
    state.animationFrame = requestAnimationFrame(animateFireflies);
  } catch (error) {
    console.error(error);
    setStatus("Camera access was blocked. Try again after allowing webcam permission.");
  }
}

function releaseCaughtFireflies(isAutoRelease = false) {
  if (state.releaseInFlight) {
    return;
  }

  const stored = state.fireflies.filter((firefly) => firefly.state === "stored");
  if (stored.length === 0) {
    return;
  }

  state.releaseInFlight = true;
  state.autoReleasePending = false;
  state.actionBoost = 1.1;
  releaseButton.disabled = true;
  jarGlow.classList.add("release-burst");
  setStatus(
    isAutoRelease
      ? "She opens the net and a river of fireflies pours back into the night sky."
      : "The jar opens and the fireflies drift back into the night."
  );

  stored.forEach((firefly, index) => {
    window.setTimeout(() => {
      const netPoint = getNetPoint();
      firefly.state = "releasing";
      firefly.x = netPoint.x + randomRange(-0.02, 0.02);
      firefly.y = netPoint.y + randomRange(-0.02, 0.02);
      firefly.velocityX = randomRange(-0.0048, 0.0048);
      firefly.velocityY = randomRange(-0.0054, -0.0016);
      firefly.releaseTTL = 120 + Math.round(Math.random() * 45);
      firefly.element.style.opacity = "1";
      updateFireflyPosition(firefly);
    }, index * 90);
  });

  state.released += stored.length;
  releasedCount.textContent = String(state.released);

  window.setTimeout(() => {
    jarGlow.classList.remove("release-burst");
    state.releaseInFlight = false;
    releaseButton.disabled = false;
    if (isAutoRelease) {
      setStatus("The whole sky sparkles again with new fireflies.");
    } else {
      setStatus("Keep moving to help the girl puppet gather another little cloud of light.");
    }
  }, 1200);
}

cameraButton.addEventListener("click", startCamera);
releaseButton.addEventListener("click", releaseCaughtFireflies);

seedFireflies();
movePuppet();
