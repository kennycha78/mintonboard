# 알고리즘을 페이지에 넣어 index.html을 만드는 빌드 스크립트
import os
d=os.path.dirname(os.path.abspath(__file__))+'/'
def read(p): return open(d+p,encoding='utf-8').read()
a=read('src/algo.js').split('\n')
a='\n'.join(l for l in a[1:] if not l.startswith('if(typeof module'))
open(d+'index.html','w',encoding='utf-8',newline='\n').write(read('src/page.html').replace('/*ALGO*/',a))
