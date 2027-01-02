# Python学习笔记其一（Python 基础 · 01）

- Canonical URL: https://mjy.js.org/posts/python-notes-0001/
- Site: TranquilYu's Blog (https://mjy.js.org/)
- Author: MaJianyu
- Published: 2025-10-01
- Category: 笔记
- Tags: Python, 编程基础, 学习笔记, 入门, 实践
- Summary: Python 编程基础笔记（一）：条件分支与 for / while 循环语句实战练习。

---

相关教程：

[Python3 条件控制 | 菜鸟教程](https://www.runoob.com/python3/python3-conditional-statements.html)

[Python3 循环语句 | 菜鸟教程](https://www.runoob.com/python3/python3-loop.html)

使用for求1-100的和：

```python
i = 0
sum = 0
for i in range(1,101):
    sum += i
print(sum)
```

使用while求1-100的和：

```python
i = 0
sum = 0
while i < 101:
    sum += i
    i += 1
```

排除1-100中含有“7”的数并求和：

```python
i = 0
sum = 0
for i in range(1,101):
    if i // 10 == 7 or i % 10 == 7:
        continue
    else:
        sum += i
print(sum)
```

亦可通过while实现：

```python
i = 0
sum = 0
while i < 101:
    if i // 10 == 7 or i % 10 == 7:
        i += 1
        continue
    else:
        sum += i
        i += 1
print(sum)
```

亦可通过将i转化为字符串排除实现：

```python
i = 0
sum = 0
for i in range(1,101):
    a = str(i)
    if "7" not in a:
        sum += i
    else:
        continue
print(sum)
```

遇到的坑：

- for、if、elif、else、while语句要加:（冒号）
- 在for或者while进行完if判断后需要对i进行自增，否则进入死循环
- continue为略过，break为中断，pass仅占位（debug用）
