import { useEffect, useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { BoxGeometry, MeshLambertMaterial, SRGBColorSpace, TextureLoader } from "three";
import { getPlaceholderTexture } from "./leafMaterials";

/**
 * Lombada quadrada: a capa flexível envolve o miolo e liga a capa à contracapa.
 * É uma faixa da mesma cartolina da capa que acompanha, a cada quadro, as raízes
 * da capa e da contracapa (livro fechado: faixa reta na espessura do bloco;
 * aberto: faixa por baixo das duas pilhas).
 *
 * A Capa 04 usa a faixa da arte-fechada. As demais opções mantêm a cor
 * amostrada da respectiva capa.
 */
const COVER_YELLOW_UV = [0.5, 0.975];
const SPINE_04_URL = `${import.meta.env.BASE_URL}book/lombada-04.png`;

export function Spine({ model, controller, manager }) {
  const ref = useRef();
  const N = model.leafCount;
  const tc = model.coverThickness;
  // Dá folga à face externa sobre as arestas das folhas no eixo da encadernação.
  const depth = tc + model.spineWidth;
  const H = model.height + model.overhang * 2;
  const gl = useThree((state) => state.gl);

  const { geometry, material, artworkUv, sampledUv } = useMemo(() => {
    const g = new BoxGeometry(1, H, depth);
    const artworkUv = g.attributes.uv.array.slice();
    const sampledUv = new Float32Array(artworkUv.length);
    for (let i = 0; i < sampledUv.length; i += 2) {
      sampledUv[i] = COVER_YELLOW_UV[0];
      sampledUv[i + 1] = COVER_YELLOW_UV[1];
    }
    g.attributes.uv.array.set(sampledUv);
    const m = new MeshLambertMaterial({ color: "#ffffff", map: getPlaceholderTexture(), toneMapped: false });
    return { geometry: g, material: m, artworkUv, sampledUv };
  }, [H, depth]);

  useEffect(() => {
    let disposed = false;
    let artwork;
    let coverTexture = getPlaceholderTexture();
    const applyTexture = () => {
      const useArtwork = artwork && manager.coverSource.url.endsWith("/capa-04.pdf");
      material.map = useArtwork ? artwork : coverTexture;
      geometry.attributes.uv.array.set(useArtwork ? artworkUv : sampledUv);
      geometry.attributes.uv.needsUpdate = true;
    };
    const texture = new TextureLoader().load(SPINE_04_URL, (loaded) => {
      if (disposed) return;
      loaded.colorSpace = SRGBColorSpace;
      loaded.anisotropy = Math.min(8, gl.capabilities.getMaxAnisotropy());
      artwork = loaded;
      applyTexture();
    });
    const unsubscribe = manager.subscribe(1, (loaded) => {
      coverTexture = loaded;
      applyTexture();
    });
    return () => {
      disposed = true;
      unsubscribe();
      texture.dispose();
    };
  }, [manager, gl, geometry, material, artworkUv, sampledUv]);
  useEffect(
    () => () => {
      geometry.dispose();
      material.dispose();
    },
    [geometry, material]
  );

  useFrame(() => {
    const mesh = ref.current;
    const groups = controller.current.groups;
    if (!mesh || !groups?.[0] || !groups?.[N - 1]) return;
    const a = groups[0].position;
    const b = groups[N - 1].position;
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const len = Math.hypot(dx, dz);
    const theta = Math.atan2(-dz, dx);
    // normal da faixa; aponta para fora do livro (oposto ao lado das páginas)
    let nx = Math.sin(theta);
    let nz = Math.cos(theta);
    const d = controller.current.delayed;
    const pages = d <= 0 ? [0, -1] : d >= N ? [0, 1] : [1, 0]; // (x, z) para onde as folhas vão
    if (nx * pages[0] + nz * pages[1] > 0) {
      nx = -nx;
      nz = -nz;
    }
    mesh.position.set((a.x + b.x) / 2 + (nx * depth) / 2, 0, (a.z + b.z) / 2 + (nz * depth) / 2);
    mesh.rotation.set(0, theta, 0);
    mesh.scale.x = Math.max(len + tc, tc);
  });

  return <mesh ref={ref} geometry={geometry} material={material} castShadow />;
}
