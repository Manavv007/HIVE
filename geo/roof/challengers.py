"""Optional offline comparisons. Supply the two pinned weights in HIVE_ROOF."""

from hashlib import sha256

import numpy as np
import onnxruntime as ort
import segmentation_models_pytorch as smp
import torch
from data import CACHE, TEST, VALID, load
from scipy.special import expit


def check(name, digest):
    path = CACHE / name
    if sha256(path.read_bytes()).hexdigest() != digest:
        raise ValueError(f"Unexpected model file {name}")
    return path


def stitched(rgb, size, stride, mean, std, predict):
    x = (
        rgb.astype(np.float32) / 255 - np.float32(mean).reshape(-1, 1, 1)
    ) / np.float32(std).reshape(-1, 1, 1)
    h, w = rgb.shape[1:]
    acc = np.zeros((h, w))
    weights = np.zeros_like(acc)
    axis = np.exp(-0.5 * ((np.arange(size) - (size - 1) / 2) / (size / 8)) ** 2)
    kernel = np.outer(axis, axis)
    for r in sorted(set(range(0, h - size + 1, stride)) | {h - size}):
        for c in sorted(set(range(0, w - size + 1, stride)) | {w - size}):
            sl = np.s_[r : r + size, c : c + size]
            prob = predict(np.ascontiguousarray(x[(None, slice(None), *sl)]))
            acc[sl] += prob * kernel
            weights[sl] += kernel
    return acc / weights


if __name__ == "__main__":
    torch.set_num_threads(4)
    options = ort.SessionOptions()
    options.intra_op_num_threads = 4
    hot = ort.InferenceSession(
        str(
            check(
                "hot.onnx",
                "9a28e28403accc06c70a3104aedb31eca50401ed23c8ba4314b26357c25e9043",
            )
        ),
        options,
        providers=["CPUExecutionProvider"],
    )
    whu = smp.UnetPlusPlus(
        encoder_name="efficientnet-b4", encoder_weights=None, classes=2
    )
    whu.load_state_dict(
        torch.load(
            check(
                "whu.pth",
                "922af7c96c0dc44256ab8b4d1a071f2151e0a921c997af80b55bb766bcc30dc6",
            ),
            map_location="cpu",
            weights_only=True,
        )
    )
    whu.eval()

    def dinov3(x):
        return expit(
            hot.run(None, {hot.get_inputs()[0].name: x})[0][0, 0].astype(np.float32)
        )

    @torch.inference_mode()
    def unet(x):
        return whu(torch.from_numpy(x)).softmax(1)[0, 1].numpy()

    norms = [(0, 1), ([0.485, 0.456, 0.406], [0.229, 0.224, 0.225])]
    for key in VALID + TEST:
        rgb, y = load(key)
        print(key, flush=True)
        p = stitched(
            rgb,
            256,
            128,
            [0.4296737853, 0.4001659668, 0.3433337280],
            [0.2056069389, 0.1673855556, 0.1598986423],
            dinov3,
        )
        np.save(CACHE / ("hot" + key), p)
        if key in VALID:

            def score(norm, rgb=rgb, y=y):
                mask = stitched(rgb, 512, 256, *norm, unet) >= 0.5
                return (mask & y).sum() / (mask | y).sum()

            norm = max(norms, key=score)
            print("WHU normalization", norm)
        np.save(CACHE / ("whu" + key), stitched(rgb, 512, 256, *norm, unet))
