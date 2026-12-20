"""CPU-only roof segmentation. Model selection uses one validation block."""

import random
import time

import numpy as np
import torch
from data import CACHE, TRAIN, VALID, load
from torch import nn
from torch.nn import functional as F


def block(ch_in, ch_out):
    return nn.Sequential(
        nn.Conv2d(ch_in, ch_out, 3, padding=1, bias=False),
        nn.BatchNorm2d(ch_out),
        nn.ReLU(),
        nn.Conv2d(ch_out, ch_out, 3, padding=1, bias=False),
        nn.BatchNorm2d(ch_out),
        nn.ReLU(),
    )


class RoofNet(nn.Module):
    def __init__(self):
        super().__init__()
        self.a, self.b, self.c = block(3, 8), block(8, 16), block(16, 24)
        self.mid = block(24, 40)
        self.d, self.e, self.f = block(64, 24), block(40, 16), block(24, 8)
        # Wider context at 1/8 resolution with a small residual branch.
        self.context = nn.Sequential(
            nn.Conv2d(40, 40, 3, dilation=2, padding=2, groups=40, bias=False),
            nn.BatchNorm2d(40),
            nn.ReLU(),
            nn.Conv2d(40, 40, 1, bias=False),
            nn.BatchNorm2d(40),
        )
        self.head = nn.Conv2d(8, 1, 1)

    def forward(self, x):
        a = self.a((x - 0.42) * 4)
        b = self.b(F.max_pool2d(a, 2))
        c = self.c(F.max_pool2d(b, 2))
        z = self.mid(F.max_pool2d(c, 2))

        z = F.relu(z + self.context(z))

        def join(s, t):
            return torch.cat(
                (s, F.interpolate(t, scale_factor=2, mode="nearest")), dim=1
            )

        d = self.d(join(c, z))
        e = self.e(join(b, d))
        return self.head(self.f(join(a, e))), d


class Inference(nn.Module):
    def __init__(self, model):
        super().__init__()
        self.model = model

    def forward(self, x):
        logits, embed = self.model(x)
        return torch.sigmoid(logits[:, :, 16:-16, 16:-16]), embed[
            :, :, 4:-4, 4:-4
        ].mean((2, 3))


def batch(images, n):
    xs, ys = [], []
    for _ in range(n):
        a, b = random.choice(images)
        y, x = random.randrange(641), random.randrange(897)
        patch = np.concatenate(
            (a[:, y : y + 128, x : x + 128], b[None, y : y + 128, x : x + 128])
        )
        patch = np.rot90(patch, random.randrange(4), axes=(1, 2))
        if random.random() < 0.5:
            patch = patch[:, :, ::-1]
        xs.append(patch[:3])
        ys.append(patch[3:])
    x = torch.from_numpy(np.stack(xs)).float() / 255
    x = (
        (x - 0.4) * (0.75 + 0.5 * torch.rand(n, 1, 1, 1))
        + 0.4
        + torch.randn(n, 1, 1, 1) * 0.07
        + torch.randn(n, 3, 1, 1) * 0.02
    ).clamp(0, 1)
    return x.contiguous(memory_format=torch.channels_last), torch.from_numpy(
        np.stack(ys)
    ).float()


if __name__ == "__main__":
    torch.set_num_threads(4)
    torch.manual_seed(23)
    random.seed(23)
    images = list(map(load, TRAIN))
    va, vy = load(VALID[0])
    print("Training positive fraction", [round(b.mean(), 3) for _, b in images])
    model = RoofNet().to(memory_format=torch.channels_last)
    optimizer = torch.optim.AdamW(model.parameters(), lr=0.002)
    steps = 2400
    sched = torch.optim.lr_scheduler.OneCycleLR(optimizer, 0.003, steps, pct_start=0.12)
    best = -1
    start = time.time()
    for step in range(1, steps + 1):
        x, y = batch(images, 8)
        optimizer.zero_grad(set_to_none=True)
        logits, _ = model(x)
        p = torch.sigmoid(logits)
        dice = 1 - (2 * (p * y).sum() + 1) / (p.sum() + y.sum() + 1)
        # Penalize mistakes on both sides of a footprint edge.
        edge = F.max_pool2d(y, 5, 1, 2) + F.max_pool2d(-y, 5, 1, 2)
        loss = F.binary_cross_entropy_with_logits(logits, y, weight=1 + edge) + dice
        loss.backward()
        optimizer.step()
        sched.step()
        if step % 60 == 0 or step == 1:
            model.eval()
            with torch.no_grad():
                out = (
                    model(torch.from_numpy(va[None]).float() / 255)[0][0, 0].numpy() > 0
                )
                val = (out & vy).sum() / (out | vy).sum()
                if val > best:
                    best = val
                    torch.save(model.state_dict(), CACHE / "best.pt")
                print(
                    step,
                    round(time.time() - start, 1),
                    round(loss.item(), 3),
                    round(val, 4),
                    flush=True,
                )
            model.train()
    model.load_state_dict(
        torch.load(CACHE / "best.pt", map_location="cpu", weights_only=True)
    )
    net = Inference(model).eval()
    torch.onnx.export(
        net,
        (torch.zeros(1, 3, 160, 160),),
        str(CACHE / "roof.onnx"),
        opset_version=17,
        input_names=["rgb"],
        output_names=["probability", "embedding"],
        dynamo=False,
    )
