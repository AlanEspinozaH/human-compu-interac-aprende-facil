import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

export class ConstellationScene {
    constructor({ container, config, mainFlowNodeIds }) {
        this.container = container;
        this.config = config;
        this.mainFlowNodeIds = mainFlowNodeIds;

        this.scene = null;
        this.camera = null;
        this.renderer = null;
        this.controls = null;
        this.raycaster = new THREE.Raycaster();
        this.mouse = new THREE.Vector2();
        this.nodes = [];
        this.connections = [];
        this.currentView = 'line';
        this.showAllConnections = false;
        this.hoveredNode = null;
        this.animationTime = 0;
        this.lineGuide = null;
        this.spiralGuide = null;

        this.animationFrameId = null;
        this.initialized = false;
        this.interactionReady = false;
        this.callbacks = {};

        this.handleResize = this.onResize.bind(this);
        this.handleMouseMove = this.onMouseMove.bind(this);
        this.handleClick = this.onClick.bind(this);
        this.handleMouseDown = this.onMouseDown.bind(this);
    }

    initialize() {
        if (this.initialized) return this;

        const width = this.container.clientWidth;
        const height = this.container.clientHeight;

        this.scene = new THREE.Scene();
        this.scene.background = new THREE.Color(this.config.colors.background);
        this.scene.fog = new THREE.FogExp2(this.config.colors.background, 0.008);

        this.camera = new THREE.PerspectiveCamera(
            this.config.camera.fov,
            width / height,
            this.config.camera.near,
            this.config.camera.far
        );
        this.camera.position.set(...this.config.camera.linePos);
        this.camera.lookAt(0, 0, 0);

        this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
        this.renderer.setSize(width, height);
        this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
        this.renderer.setClearColor(this.config.colors.background);
        this.container.appendChild(this.renderer.domElement);
        this.renderer.domElement.tabIndex = -1;

        this.controls = new OrbitControls(this.camera, this.renderer.domElement);
        this.controls.enableDamping = true;
        this.controls.dampingFactor = 0.05;
        this.controls.minDistance = 8;
        this.controls.maxDistance = 190;
        this.controls.autoRotate = false;
        this.controls.autoRotateSpeed = 0.25;

        this.setupLighting();
        this.createStarfield();
        window.addEventListener('resize', this.handleResize);
        this.initialized = true;

        return this;
    }

    setupLighting() {
        const ambient = new THREE.AmbientLight(0x404060, 0.45);
        this.scene.add(ambient);

        const mainLight = new THREE.DirectionalLight(0xffffff, 0.85);
        mainLight.position.set(50, 50, 50);
        this.scene.add(mainLight);

        const fillLight = new THREE.DirectionalLight(0x4444aa, 0.35);
        fillLight.position.set(-50, 20, -50);
        this.scene.add(fillLight);

        const pointLight = new THREE.PointLight(0xffffff, 0.45, 160);
        pointLight.position.set(0, 10, 0);
        this.scene.add(pointLight);
    }

    createStarfield() {
        const starsGeometry = new THREE.BufferGeometry();
        const starsCount = 1700;
        const positions = new Float32Array(starsCount * 3);
        const colors = new Float32Array(starsCount * 3);

        for (let i = 0; i < starsCount; i++) {
            const i3 = i * 3;
            positions[i3] = (Math.random() - 0.5) * 620;
            positions[i3 + 1] = (Math.random() - 0.5) * 620;
            positions[i3 + 2] = (Math.random() - 0.5) * 620;
            colors[i3] = 0.85 + Math.random() * 0.15;
            colors[i3 + 1] = 0.85 + Math.random() * 0.15;
            colors[i3 + 2] = 0.9 + Math.random() * 0.1;
        }

        starsGeometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
        starsGeometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));

        const starsMaterial = new THREE.PointsMaterial({
            size: 0.5,
            vertexColors: true,
            transparent: true,
            opacity: 0.75,
            sizeAttenuation: true
        });

        this.scene.add(new THREE.Points(starsGeometry, starsMaterial));
    }

    createGuides() {
        this.lineGuide = this.createLineGuide();
        this.spiralGuide = this.createSpiralGuide();
        this.scene.add(this.lineGuide);
        this.scene.add(this.spiralGuide);
    }

    createLineGuide() {
        const group = new THREE.Group();
        const points = this.mainFlowNodeIds.map((_, index) => this.getLinePosition(index + 1));
        const geometry = new THREE.BufferGeometry().setFromPoints(points);
        const material = new THREE.LineBasicMaterial({
            color: 0x4facfe,
            transparent: true,
            opacity: 0.38
        });
        group.add(new THREE.Line(geometry, material));

        points.forEach((point, index) => {
            const ring = new THREE.Mesh(
                new THREE.TorusGeometry(1.65, 0.04, 12, 48),
                new THREE.MeshBasicMaterial({
                    color: 0x4facfe,
                    transparent: true,
                    opacity: 0.18
                })
            );
            ring.position.copy(point);
            ring.rotation.x = Math.PI / 2;
            ring.name = `line-step-${index + 1}`;
            group.add(ring);
        });

        return group;
    }

    createSpiralGuide() {
        const group = new THREE.Group();
        const points = [];
        const turns = 2.5;
        const pointsPerTurn = 70;

        for (let i = 0; i <= turns * pointsPerTurn; i++) {
            const t = i / pointsPerTurn;
            const angle = t * 2 * Math.PI;
            const r = 4 + t * 3.1;
            points.push(new THREE.Vector3(
                r * Math.cos(angle),
                r * Math.sin(angle),
                (t - 1.25) * 7
            ));
        }

        const geometry = new THREE.BufferGeometry().setFromPoints(points);
        const material = new THREE.LineBasicMaterial({
            color: 0x333355,
            transparent: true,
            opacity: 0.32
        });
        group.add(new THREE.Line(geometry, material));
        return group;
    }

    loadNodes(events) {
        events.forEach(event => this.createNode(event));
        this.createConnections();
    }

    syncNodeGroup(groupId, events) {
        const desiredNodes = new Map(events.map(event => [event.id, event]));
        const currentNodes = this.nodes.filter(
            node => node.userData.groupId === groupId
        );
        let changed = false;

        for (const node of currentNodes) {
            if (desiredNodes.has(node.userData.id)) continue;
            this.removeNode(node);
            changed = true;
        }

        for (const eventData of events) {
            const existing = this.findNodeById(eventData.id);
            if (!existing) {
                this.createNode({ ...eventData, groupId });
                changed = true;
                continue;
            }

            const nextPosition = this.getPositionForView(eventData);
            if (!existing.position.equals(nextPosition)) {
                existing.position.copy(nextPosition);
                changed = true;
            }

            const metadataChanged = [
                'nombre',
                'descripcion',
                'estado',
                'locked',
                'color'
            ].some(key => existing.userData[key] !== eventData[key]);
            Object.assign(existing.userData, eventData, { groupId });
            if (metadataChanged) {
                this.updateNodeMetadata(existing, eventData);
                changed = true;
            }
        }

        if (changed) {
            this.rebuildConnections();
        }
    }

    getLinePosition(order) {
        const step = Math.max(1, Number(order) || 1) - 1;
        const x = (step - 2.5) * 11.5;
        const y = Math.sin(step * 0.75) * 2.5;
        const z = Math.cos(step * 0.75) * 2.0;
        return new THREE.Vector3(x, y, z);
    }

    getSpiralPosition(order) {
        const step = Math.max(1, Number(order) || 1) - 1;
        const total = this.mainFlowNodeIds.length;
        const angle = (step / total) * Math.PI * 2;
        const radius = 12 + (step % 2) * 5;
        const x = radius * Math.cos(angle);
        const y = radius * Math.sin(angle);
        const z = (step - (total - 1) / 2) * 2.2;
        return new THREE.Vector3(x, y, z);
    }

    getPositionForView(eventData) {
        const [x, y, z] = eventData.position;
        return new THREE.Vector3(x, y, z);
    }

    getCategoryColor(category) {
        return this.config.colors[category] || this.config.colors.default;
    }

    createNode(eventData) {
        const position = this.getPositionForView(eventData, 'line');
        const baseRadius = eventData.radius || 1.55;
        const color = eventData.color;

        const geometry = new THREE.SphereGeometry(baseRadius, 32, 32);
        const material = new THREE.MeshPhongMaterial({
            color,
            emissive: color,
            emissiveIntensity: eventData.locked ? 0.3 : 0.5,
            transparent: true,
            opacity: eventData.locked ? 0.68 : 0.95,
            shininess: 100
        });

        const mesh = new THREE.Mesh(geometry, material);
        mesh.position.copy(position);
        mesh.userData = {
            ...eventData,
            originalScale: 1,
            baseRadius,
            originalColor: color,
            flowNode: this.mainFlowNodeIds.includes(eventData.id)
        };

        this.scene.add(mesh);
        this.nodes.push(mesh);
        this.createGlow(mesh, color, baseRadius);
        this.createRing(mesh, color, baseRadius);
        this.createLabel(mesh, eventData.nombre, eventData.estado);
        this.restoreNodeAppearance(mesh);
        return mesh;
    }

    createGlow(parentMesh, color, baseRadius) {
        const glow = new THREE.Mesh(
            new THREE.SphereGeometry(baseRadius * 2.15, 32, 32),
            new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.12 })
        );
        glow.name = 'glow';
        parentMesh.add(glow);
    }

    createRing(parentMesh, color, baseRadius) {
        const ring = new THREE.Mesh(
            new THREE.RingGeometry(baseRadius * 1.35, baseRadius * 1.55, 32),
            new THREE.MeshBasicMaterial({
                color,
                transparent: true,
                opacity: 0.24,
                side: THREE.DoubleSide
            })
        );
        ring.name = 'ring';
        ring.rotation.x = Math.PI / 2;
        parentMesh.add(ring);
    }

    createLabel(parentMesh, name, subtitle) {
        const canvas = document.createElement('canvas');
        const context = canvas.getContext('2d');
        canvas.width = 320;
        canvas.height = 86;

        context.fillStyle = 'rgba(0, 0, 0, 0.65)';
        context.roundRect(0, 0, 320, 86, 10);
        context.fill();

        context.font = 'bold 19px Arial';
        context.fillStyle = '#ffffff';
        context.textAlign = 'center';
        const displayName = name.length > 28
            ? `${name.slice(0, 27)}…`
            : name;
        context.fillText(displayName, 160, 34);

        context.font = '15px Arial';
        context.fillStyle = `#${parentMesh.userData.color.toString(16).padStart(6, '0')}`;
        context.fillText(subtitle, 160, 62);

        const texture = new THREE.CanvasTexture(canvas);
        const sprite = new THREE.Sprite(new THREE.SpriteMaterial({
            map: texture,
            transparent: true,
            opacity: 0.9
        }));
        const [labelWidth, labelHeight] = parentMesh.userData.labelScale
            || [8.7, 2.35];
        sprite.scale.set(labelWidth, labelHeight, 1);
        sprite.position.y = parentMesh.userData.baseRadius * 3 + 1.2;
        sprite.name = 'label';
        parentMesh.add(sprite);
    }

    createConnections() {
        this.nodes.forEach(sourceNode => {
            const sourceData = sourceNode.userData;
            if (!sourceData.conexiones?.length) return;

            sourceData.conexiones.forEach(targetId => {
                const targetNode = this.nodes.find(node => node.userData.id === targetId);
                if (targetNode) this.createConnectionCurve(sourceNode, targetNode);
            });
        });
        this.updateConnectionGeometries();
    }

    rebuildConnections() {
        this.clearConnections();
        this.createConnections();
    }

    clearConnections() {
        for (const connection of this.connections) {
            this.scene.remove(connection.mesh);
            connection.mesh.geometry.dispose();
            connection.mesh.material.dispose();
            this.scene.remove(connection.arrow);
            connection.arrow.geometry.dispose();
            connection.arrow.material.dispose();
        }
        this.connections = [];
    }

    removeNode(node) {
        if (this.hoveredNode === node) {
            this.hoveredNode = null;
            this.callbacks.onNodeLeave?.();
        }

        this.scene.remove(node);
        this.nodes = this.nodes.filter(candidate => candidate !== node);
        node.traverse(object => {
            object.geometry?.dispose();
            const materials = Array.isArray(object.material)
                ? object.material
                : [object.material];
            for (const material of materials) {
                if (!material) continue;
                material.map?.dispose();
                material.dispose();
            }
        });
    }

    createConnectionCurve(nodeA, nodeB) {
        const geometry = new THREE.BufferGeometry();
        const material = new THREE.LineBasicMaterial({
            color: nodeA.userData.color,
            transparent: true,
            opacity: 0.28
        });
        const line = new THREE.Line(geometry, material);
        line.name = 'connection';

        const arrow = new THREE.Mesh(
            new THREE.ConeGeometry(0.32, 0.85, 16),
            new THREE.MeshBasicMaterial({ color: nodeA.userData.color })
        );
        arrow.name = 'connection-arrow';

        this.scene.add(line);
        this.scene.add(arrow);
        this.connections.push({ source: nodeA, target: nodeB, mesh: line, arrow });
    }

    buildConnectionPoints(nodeA, nodeB) {
        const start = nodeA.position.clone();
        const end = nodeB.position.clone();
        const mid = new THREE.Vector3().addVectors(start, end).multiplyScalar(0.5);

        mid.y += 2.6;
        mid.z += 0.8;

        const curve = new THREE.QuadraticBezierCurve3(start, mid, end);
        return curve.getPoints(46);
    }

    updateConnectionGeometries() {
        this.connections.forEach(connection => {
            const points = this.buildConnectionPoints(connection.source, connection.target);
            connection.mesh.geometry.dispose();
            connection.mesh.geometry = new THREE.BufferGeometry().setFromPoints(points);

            const direction = connection.target.position.clone()
                .sub(connection.source.position)
                .normalize();
            const distanceFromTarget = connection.target.userData.baseRadius + 0.65;
            connection.arrow.position.copy(
                connection.target.position.clone().addScaledVector(direction, -distanceFromTarget)
            );
            connection.arrow.quaternion.setFromUnitVectors(
                new THREE.Vector3(0, 1, 0),
                direction
            );
        });
    }

    updateConnectionsVisibility() {
        this.connections.forEach(connection => {
            const visible = connection.source.visible && connection.target.visible;
            connection.mesh.visible = visible;
            connection.arrow.visible = visible;
            connection.mesh.material.opacity = visible ? 0.52 : 0;
        });
    }

    setupInteraction(callbacks) {
        this.callbacks = callbacks;
        if (this.interactionReady) return;

        const canvas = this.renderer.domElement;
        canvas.addEventListener('mousemove', this.handleMouseMove);
        canvas.addEventListener('click', this.handleClick);
        canvas.addEventListener('mousedown', this.handleMouseDown);
        this.interactionReady = true;
    }

    getMainNodeFromIntersection(object) {
        let current = object;
        while (current) {
            if (this.nodes.includes(current)) return current;
            current = current.parent;
        }
        return null;
    }

    getIntersection(event) {
        const rect = this.renderer.domElement.getBoundingClientRect();
        this.mouse.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
        this.mouse.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
        this.raycaster.setFromCamera(this.mouse, this.camera);

        const intersections = this.raycaster.intersectObjects(
            this.nodes.filter(node => node.visible),
            true
        );
        return intersections.length
            ? this.getMainNodeFromIntersection(intersections[0].object)
            : null;
    }

    onMouseMove(event) {
        const node = this.getIntersection(event);

        if (node?.userData) {
            if (this.hoveredNode !== node) {
                this.unhoverNode();
                this.hoverNode(node);
                this.hoveredNode = node;
            }
            this.callbacks.onNodeHover?.(node, event);
            return;
        }

        this.unhoverNode();
        this.hoveredNode = null;
        this.callbacks.onNodeLeave?.();
    }

    hoverNode(node) {
        node.scale.setScalar(1.28);
        node.material.emissiveIntensity = 0.9;
        const glow = node.getObjectByName('glow');
        if (glow) glow.material.opacity = 0.28;
        const ring = node.getObjectByName('ring');
        if (ring) ring.material.opacity = 0.58;
    }

    unhoverNode() {
        if (!this.hoveredNode) return;
        this.hoveredNode.scale.setScalar(1);
        this.callbacks.onNodeVisualReset?.(this.hoveredNode);
    }

    onClick(event) {
        const node = this.getIntersection(event);
        if (node) {
            this.callbacks.onNodeSelect?.(node);
        } else {
            this.callbacks.onCanvasDeselect?.();
        }
    }

    onMouseDown() {
        this.controls.autoRotate = false;
    }

    setView() {
        this.nodes.forEach(node => {
            node.position.copy(this.getPositionForView(node.userData));
        });
        this.updateConnectionGeometries();
    }

    resetCamera() {
        this.camera.position.set(...this.config.camera.linePos);
        this.controls.target.set(0, 0, 0);
        this.controls.autoRotate = false;
    }

    focusCameraOnNode(node) {
        const targetPos = node.position.clone();
        const cameraOffset = new THREE.Vector3(0, 7, 24);
        const endCamera = targetPos.clone().add(cameraOffset);
        const startPos = this.camera.position.clone();
        const startTarget = this.controls.target.clone();
        let progress = 0;

        const animateCamera = () => {
            progress += 0.035;
            if (progress >= 1) {
                this.controls.target.copy(node.position);
                return;
            }
            const ease = 1 - Math.pow(1 - progress, 3);
            this.camera.position.lerpVectors(startPos, endCamera, ease);
            this.controls.target.lerpVectors(startTarget, node.position, ease);
            requestAnimationFrame(animateCamera);
        };
        animateCamera();
    }

    setShowAllConnections(showAllConnections) {
        this.showAllConnections = showAllConnections;
    }

    setNodeVisibility(predicate) {
        this.nodes.forEach(node => {
            const visible = predicate(node.userData);
            node.visible = visible;
            ['glow', 'ring', 'label'].forEach(name => {
                const child = node.getObjectByName(name);
                if (child) child.visible = visible;
            });
        });
    }

    updateNodeStateVisual(node, { completed, current }) {
        const baseColor = completed
            ? this.config.colors.completed
            : node.userData.originalColor;
        node.material.color.setHex(baseColor);
        node.material.emissive.setHex(
            current && !completed ? this.config.colors.current : baseColor
        );
        node.material.emissiveIntensity = completed ? 0.82 : current ? 0.72 : 0.45;
        node.material.opacity = completed ? 1.0 : current ? 0.96 : 0.72;

        const glow = node.getObjectByName('glow');
        if (glow) {
            glow.material.color.setHex(completed ? this.config.colors.completed : baseColor);
            glow.material.opacity = completed ? 0.22 : current ? 0.2 : 0.1;
        }

        const ring = node.getObjectByName('ring');
        if (ring) {
            ring.material.color.setHex(
                current && !completed ? this.config.colors.current : baseColor
            );
            ring.material.opacity = completed ? 0.55 : current ? 0.48 : 0.22;
        }
    }

    restoreNodeAppearance(node) {
        node.material.emissiveIntensity = node.userData.locked ? 0.3 : 0.5;
        node.material.opacity = node.userData.locked ? 0.68 : 0.95;

        const glow = node.getObjectByName('glow');
        if (glow) glow.material.opacity = node.userData.locked ? 0.08 : 0.12;

        const ring = node.getObjectByName('ring');
        if (ring) ring.material.opacity = node.userData.locked ? 0.16 : 0.24;
    }

    clearHover() {
        this.unhoverNode();
        this.hoveredNode = null;
    }

    getInteractionElement() {
        return this.renderer.domElement;
    }

    setCursor(cursor) {
        this.renderer.domElement.style.cursor = cursor;
    }

    forEachNode(callback) {
        this.nodes.forEach(callback);
    }

    findNodeById(nodeId) {
        return this.nodes.find(node => node.userData.id === nodeId);
    }

    updateNodeMetadata(node, changes) {
        Object.assign(node.userData, changes);

        const currentLabel = node.getObjectByName('label');
        if (currentLabel) {
            currentLabel.material.map?.dispose();
            currentLabel.material.dispose();
            node.remove(currentLabel);
        }

        this.createLabel(
            node,
            node.userData.nombre,
            node.userData.estado
        );
        this.restoreNodeAppearance(node);
    }

    highlightRoute(sourceId, targetId, { reducedMotion = false } = {}) {
        const source = this.findNodeById(sourceId);
        const target = this.findNodeById(targetId);
        if (!source || !target) return;

        const points = this.buildConnectionPoints(source, target);
        const geometry = new THREE.BufferGeometry().setFromPoints(points);
        const material = new THREE.LineBasicMaterial({
            color: 0xf59e0b,
            transparent: true,
            opacity: reducedMotion ? 0.9 : 0
        });
        const line = new THREE.Line(geometry, material);
        const arrow = new THREE.Mesh(
            new THREE.ConeGeometry(0.38, 0.95, 16),
            new THREE.MeshBasicMaterial({
                color: 0xf59e0b,
                transparent: true,
                opacity: reducedMotion ? 0.9 : 0
            })
        );
        this.scene.add(line);
        this.scene.add(arrow);

        const dispose = () => {
            this.scene.remove(line);
            this.scene.remove(arrow);
            geometry.dispose();
            material.dispose();
            arrow.geometry.dispose();
            arrow.material.dispose();
        };
        if (reducedMotion) {
            const direction = target.position.clone()
                .sub(source.position)
                .normalize();
            arrow.position.copy(points.at(-2));
            arrow.quaternion.setFromUnitVectors(
                new THREE.Vector3(0, 1, 0),
                direction
            );
            window.setTimeout(dispose, 900);
            return;
        }

        const startedAt = performance.now();
        const duration = 1400;
        const animateRoute = now => {
            const progress = Math.min(1, (now - startedAt) / duration);
            const pointIndex = Math.min(
                points.length - 1,
                Math.max(1, Math.floor(progress * (points.length - 1)))
            );
            geometry.setDrawRange(0, pointIndex + 1);
            material.opacity = 0.35 + Math.sin(progress * Math.PI) * 0.65;
            arrow.material.opacity = material.opacity;
            arrow.position.copy(points[pointIndex]);
            const previous = points[Math.max(0, pointIndex - 1)];
            const direction = points[pointIndex].clone()
                .sub(previous)
                .normalize();
            arrow.quaternion.setFromUnitVectors(
                new THREE.Vector3(0, 1, 0),
                direction
            );
            if (progress < 1) {
                requestAnimationFrame(animateRoute);
            } else {
                dispose();
            }
        };
        requestAnimationFrame(animateRoute);
    }

    start() {
        if (this.animationFrameId !== null) return;

        const animate = () => {
            this.animationFrameId = requestAnimationFrame(animate);
            this.animationTime = performance.now() * 0.001;
            this.updateConnectionsVisibility();

            this.nodes.forEach((node, index) => {
                const ring = node.getObjectByName('ring');
                if (ring) {
                    const pulse =
                        Math.sin(this.animationTime * 2 + index * 0.45) * 0.05 + 1;
                    ring.scale.setScalar(pulse);
                    ring.rotation.z += 0.006;
                }

                const glow = node.getObjectByName('glow');
                if (glow) {
                    const glowPulse =
                        Math.sin(this.animationTime * 1.5 + index * 0.3) * 0.03 + 1;
                    glow.scale.setScalar(glowPulse);
                }
            });

            this.controls.update();
            this.renderer.render(this.scene, this.camera);
        };

        animate();
    }

    onResize() {
        const width = this.container.clientWidth;
        const height = this.container.clientHeight;
        this.camera.aspect = width / height;
        this.camera.updateProjectionMatrix();
        this.renderer.setSize(width, height);
    }
}
