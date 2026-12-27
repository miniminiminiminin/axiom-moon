# 브라우저에서 자라는 달

**[열기](https://miniminiminiminin.github.io/axiom-moon/)** · [English](README.md)

![페이지가 그린 달](docs/moon.jpg)

280 KB짜리 HTML 한 파일이고, 사진은 한 장도 없다. 보는 사람의 그래픽카드가 보고 있는 곳의 땅을 그 자리에서 기른다. 처음 보이는 것은 지금 이 순간 하늘에 떠 있는 달이다.

끌면 돌아가고, 휠이나 두 손가락으로 다가간다. 오른쪽 단추나 Shift로 끌면 비스듬히 본다. 아래 달들을 밀면 날짜가 흐른다. WebGPU가 있는 브라우저(최신 Chrome, Edge, Safari)가 필요하다.

## 잰 것과 기른 것

| 재서 숫자로 보내는 것 (124 KB) | 카드에서 자라는 것 |
|---|---|
| 폭 20~250 km 충돌구 6,928개의 자리, 폭, 남은 깊이 | 폭 20 km보다 작은 충돌구 전부. 땅이 늙은 만큼 우연으로 떨어진다 |
| 34 km 간격의 높낮이 | 언덕, 충돌구 벽과 계단, 가운데 봉우리, 돌무더기 |
| 21~57 km 간격의 용암 자리, 밝기, 색조, 거칠기 | 바닷가, 주름 능선, 2차 충돌구, 광조, 흙 |

그래서 바다와 이름 있는 충돌구는 실제 자리에 있지만, 몇 km짜리 충돌구는 실제와 다르다.

## 빌드와 시험

```sh
python moon/build.py --genome moon/moon.json --out dist/index.html
node --test moon/test_sky.mjs moon/test_moon.mjs
python moon/opens.py dist/index.html          # playwright가 필요하다. 그래픽카드가 없으면 --soft
```

`main`에 올리면 이 셋이 돌고, 모두 통과하면 페이지가 바로 바뀐다. 자료 출처와 라이선스는 [영문 README](README.md#sources)에 있다.
