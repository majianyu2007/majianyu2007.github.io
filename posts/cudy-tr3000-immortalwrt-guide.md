# 西农宿舍校园网 OpenWrt 折腾不完全指北

- Canonical URL: https://mjy.js.org/posts/cudy-tr3000-immortalwrt-guide/
- Site: TranquilYu's Blog (https://mjy.js.org/)
- Author: MaJianyu
- Published: 2026-12-23
- Category: 教程
- Tags: OpenWrt, ImmortalWrt, 路由器, 校园网, IPv6, Linux, 教程
- Summary: 一份西农学子能直接照着配的宿舍 OpenWrt 实操手册：从 Cudy TR3000 v1 的 122M U-Boot 刷机与防变砖，到校园网多拨均衡、IPv6 /128 与 IAID=1 排坑、AdGuardHome 接管 DNS、UA3F 兼容、USB 挂中兴 F50 副线分流，以及 MT7981 常见硬件 Bug 排查。

---

这篇教程其实咕咕咕鸽鸽鸽🕊了很久。最开始买 Cudy TR3000 v1 看中的是体积小、MT7981B 性能放宿舍完全够用，但是最近似乎出了Cudy TR3600 支持WiFi7，笔者感觉并无必要；

> 其实 Cudy TR3000 本身是一个出口转内销的产品，具有相当的溢价，如果不追求极致的折腾，或者不追求小体积，海鲜市场收个可刷 OpenWrt 的路由器即可。

后来为了把宿舍的整体网络架构优化至“插上电几个月不用管”，即无人值守的最佳状态，从刷大分区 U-Boot、编译客制化 ImmortalWrt 25.12，到多拨提速、修校园网 IPv6、配 AdGuardHome 和 USB 挂随身 Wi-Fi，把能踩的坑基本踩了一遍，最终写就这篇不完全指北，供后人折腾的时候避雷😭。

文章是在西北农林科技大学宿舍校园网环境下写成的。本校具有包括但不限于以下特点：

- **IPv4 需要网页认证且运营商无限流量账号单账号限速**（学号认证享受满速）
- **有接入终端检测**（实测并不严格，不过为了防患于未然，本指北还是简要介绍）
- **IPv6 只下发 `/128` 单个地址而不给前缀（PD），外加学校 DHCPv6 服务器的实现有点灵车**。

国内不少高校校园网都是类似的情况，哪怕你用的不是同一台路由器，里面的 LuCI 配置思路、命令和排坑步骤也基本通用。

笔者使用的 Cudy TR3000 v1（128M / 122M 分卷）25.12 固件编译脚本和补丁都放在开源仓库 [majianyu2007/immortalwrt-mt7981-cudy-tr3000](https://github.com/majianyu2007/immortalwrt-mt7981-cudy-tr3000) 里，可供读者参考。本仓库基于 [xiabee.eu.org](https://xiabee.eu.org/) 修改而来。

## 准备：硬件购置与接线建议

首先简要说明一下笔者所使用的设备情况：

- **主路由**：Cudy TR3000 v1（128M SPI-NAND 版，MT7981B 双核 + 512M 内存，1× 2.5G WAN `eth0` + 1× 1G LAN `eth1` + 1× USB 3.0）。再次提醒，本路由器具有一定**溢价**，慎重考虑！
- **固件**：ImmortalWrt 25.12（Linux 6.12 主线驱动，开源 `mt76` / `mt7915e` 无线驱动（为什么选择开源驱动？参考：[**SAEnguine**](https://subjective.work/blog/saenguine/en.html)），`apk` 包管理）。旧版 24.10（`mt_wifi`）也可以参考大部分网络配置，只是无线接口名和部分包名不一样，且包管理器是opkg。
- **扩展有线口（可选）**：TR3000 背面就一个千兆 LAN 口，宿舍有台式机、NAS 等多台有线设备的话，找台闲置千兆路由器关掉 Wi-Fi 和 DHCP 当纯交换机挂在 `eth1` 下就行（或者买个几十块的五口铁壳千兆交换机）。笔者宿舍有 NAS 和台式机，因此选择了一台闲置的华为千兆路由器做交换机。
- **USB 备用/副线（可选）**：我的 Cudy 的 USB 口挂了一台插流量卡的中兴 F50 随身 Wi-Fi（ImmortalWrt 系统里识别为 `eth2`）。**重点提醒**：5G 随身 Wi-Fi 在信号差或者满速时峰值电流比较大，千万不要直接走路由器 USB 口供电，很容易掉线甚至把路由器的 USB 控制器拖死。十分建议买根**一分二供电/数据转接头**，让 F50 单独插电源头，只把数据线接进 TR3000。

![Cudy TR3000 v1 外观与背面接口：从左到右为 USB 3.0、千兆 LAN、2.5G WAN 和 Type-C 供电口，侧面带拨动开关与 Reset 键](../images/cudy-tr3000-immortalwrt-guide/tr3000-hardware.webp)

实际放到宿舍桌面上，我把 Cudy TR3000 和中兴 F50 塞进了一套拼多多买的**合体散热底座**（底座下面带一个小风扇吹风，TR3000 平时温度能直接从 70°C 左右压到 40°C 上下，非常舒适）：

![宿舍实际接线实拍：Cudy TR3000 放进带风扇的合体散热底座，右侧搭配中兴 F50 与海备思 Type-C 充电数据二合一转接头](../images/cudy-tr3000-immortalwrt-guide/desk-wiring-setup.webp)

对照上面这张实拍，从左到右介绍一下笔者的连线，仅供参考：

1. **最左侧白色电源线**：从散热底座引出来的 Type-C 供电线，插到 Cudy TR3000 的电源口；底座中右位置那根插进底座本体的白色线是总电源输入，同时给底座小风扇和 Cudy TR3000 供电。这里建议选用至少5V 3A以上充电器。
2. **黑色镀金头超六类网线**：插在 2.5G WAN 口（`eth0`），直接连宿舍墙上的校园网口。实际上校园网的协商速率只有 1Gbps 😄（实际上大多时候跑不到 1Gbps）。
3. **白色短网线**：Cudy TR3000 的附赠线，插在千兆 LAN 口（`eth1`），往下连到一台关掉 Wi-Fi 和 DHCP 的华为路由器，当千兆交换机扩展有线口。
4. **右侧 USB 组合**：Cudy TR3000 的 USB-A 口上先插了一个 **USB-A 转 C 转接头**，接一根扁平 **C to C 短线** 连到 F50 上的**海备思（Hagibis）Type-C 充电+数据二合一转接头**，二合一转接头的另一口接上方来的独立白色供电线。这么一种复杂的操作方式是因为 F50 直接吃路由器 USB 供电很容易供电不足掉线，挂此二合一转接头就能把「独立充电」和「传给 Cudy 的 USB 数据」拆开；前面多套一个 USB-A 转 C 转接头主要是图稳定供电和握手（直接用一根正常的 A to C 数据线连过去其实也没问题），是前期研究 Cudy TR3000 直供电 F50 的遗留产物。

如果你只需要把路由器刷好、连上校园网（含多拨、IPv6、去广告），看 **第一步到第五步** 就能满足你的需求；如果有挂随身 Wi-Fi 进行境外流量分流或者远程连回宿舍的需求，再接着看进阶部分。

---

## 第一步：刷 U-Boot 与 122M 大分区固件

### 先搞清 Cudy TR3000 复杂的分区布局，切勿混刷！

Cudy TR3000 v1 128M 版网上流传的固件布局太杂，名字看着都带 `ubootmod`，其实底层偏移和卷结构并不互通。动手前务必确认自己想给机器刷何种分区布局：

| 布局 | `ubi` 设备树范围 | UBI 卷结构 | 对应固件 | 说明 |
| :--- | :--- | :--- | :--- | :--- |
| 原厂 64M | 64 MiB | 原厂分区 | 原厂 / stock | 装不了几个插件就爆空间 |
| 常见 ubootmod (112M) | `0x5c0000` / `0x7000000` | `kernel` + `rootfs` + `rootfs_data` | 常见 24.10 ubootmod | 尾部浪费了约 10 MiB |
| 上游 25.12 官方 ubootmod | `0x5c0000` / `0x7a40000` | 单 `fit` 卷 | 官方 `sysupgrade.itb` | 依赖 `chosen/rootdisk`，与三卷不互通 |
| **本仓库 122M 三卷** | **`0x5c0000` / `0x7a40000`** | **`kernel` + `rootfs` + `rootfs_data`** | **自编译 `sysupgrade.bin`** | 沿用 128M 三分区 DHCP U-Boot，装完全套服务 `/overlay` 仍剩约 45 MiB |

计算一下实际空间：整颗 128 MiB（`0x8000000`）闪存前 5.75 MiB（`0x000000–0x5c0000`）留给 `BL2`、`u-boot-env`、`Factory` 和 `FIP`，剩下 `0x7a40000`（122.25 MiB）全给 `ubi`。扣掉 MediaTek NMBM[^1] 坏块保留后，内核看到 `mtd5` 是 `119,799,808` 字节（约 114.25 MiB），每个逻辑擦除块净容量 124 KiB，空间相当宽裕。当然如果你的财力雄厚也可以直接考虑上 256M 版本的 Cudy TR3000，或是分离主路由与软路由，使用类似 NanoPi 这样的软路由进行网络客制化。但是笔者窃以为，256M 的 Cudy TR3000 的实际实用性和空间利用性不强，（绝对不是因为笔者没钱……

### 刷 U-Boot 与备份 `Factory`

先给机器刷入支持 64M / 112M / 122M 三分区的 DHCP U-Boot（基于 `hanwckf/bl-mt798x` 的 `weekdaycare/bl-mt798x-dhcpd`，注意不要混刷 256M 单分区的 U-Boot）。有关如何由官方固件刷入 U-Boot 的教程可以参考 [xiabee.eu.org/install.html](https://xiabee.eu.org/install.html)，官方过渡固件可以找客服要。

刷完 U-Boot 以后，**断电 → 按住侧面 <kbd>Reset</kbd> 键不放 → 插电等几秒松开**，电脑网线接路由器 LAN 口会自动拿到 IP，浏览器打开 `http://192.168.1.1` 就能看到恢复界面：

![MT798x DHCP U-Boot 恢复界面：按住 Reset 通电后网线接 LAN 口，打开 192.168.1.1 即可刷写固件或备份分区](../images/cudy-tr3000-immortalwrt-guide/uboot-recovery-webui.webp)

> [!warning] 刷固件之前，第一件事永远是备份 `Factory` 分区
> `Factory` 分区里存着你这台机器出厂校准的 2.4G/5G 射频参数（EEPROM）。如果手滑清空了，或是变砖等等，Wi-Fi 信号会直接废掉一半，而且拿别人机器的备份分区刷回来也无济于事。在 U-Boot 左侧点「备份」存一份到电脑上，或者进 OpenWrt SSH 用 `dd if=/dev/mtd2 of=/tmp/factory.bin` 拷贝出来保存好（具体 `mtd` 编号用 `cat /proc/mtd` 查询）。

如果你是全新刷机，在 U-Boot 界面选「固件升级」，上传 `122M` 布局的 `sysupgrade.bin` 等待自动重启即可。

> [!tip] 固件从哪来？（不用自己装 Linux 电脑）
> 直接 Fork [我的固件仓库](https://github.com/majianyu2007/immortalwrt-mt7981-cudy-tr3000)，进仓库的 **Actions** 页，选中 `TR3000 122M · 25.12 mt76`（或在 `ImmortalWrt Builder` 里勾选 `mt76`）点 **Run workflow**，等大约半小时跑完，在最下面的 Artifacts 里把 `candidate` 压缩包下下来，里面就是现成的 `sysupgrade.bin`、`SHA256SUMS` 和过渡包。

### 如果之前在跑 24.10，怎么保留配置直升 25.12

笔者此前使用的 ImmortalWrt 24.10 固件采用了 MediaTek 闭源 WiFi 驱动（`mt_wifi`）。随着 [**SAEnguine**](https://subjective.work/blog/saenguine/en.html) 安全漏洞的披露，MediaTek 闭源无线驱动在 WPA3-SAE 认证机制中的安全问题受到关注。考虑到闭源驱动的安全审计及后续漏洞修复较为依赖芯片厂商，笔者决定将 ImmortalWrt 升级至 25.12，并迁移至 Linux 内核的开源 `mt76` 无线驱动。

**需要注意的是，从 24.10 首次迁移至 25.12 时，不可直接通过旧版 LuCI 上传 `.bin` 固件进行常规升级。** 此次跨版本升级涉及设备树、固件升级机制、无线驱动及包管理体系的变化，主要存在以下两个问题：

- **固件升级机制不兼容：** 旧版 `sysupgrade` 脚本依赖设备树中的 `chosen/rootdisk` 节点定位根文件系统所在的存储设备，而当前设备树并未提供该节点，导致旧版升级脚本无法正确识别升级目标。
- **旧版配置与新版系统不兼容：** MediaTek 闭源 `mt_wifi` 驱动与开源 `mt76` 驱动在无线接口命名、UCI 配置结构及无线网络初始化机制上存在差异。同时，ImmortalWrt 25.12 已由 `opkg` 迁移至 `apk` 包管理器。若在升级过程中直接保留旧版配置，可能引入不兼容的无线网络配置、软件包配置及自定义启动脚本，导致无线接口初始化失败、网络服务异常，甚至使设备失联。

因此，升级应按照跨版本、跨驱动的系统迁移处理：最稳妥的常规做法是不保留配置、刷完后重新配置网络与无线，避免直接把旧版完整配置硬灌进新系统。但如果想省事保留配置直升，就得走下面这套过渡包方案：

正确顺序是先在旧版 LuCI 安装同批次编译产出的过渡包 `cudy-first-hop`，然后再上传同批次 `sysupgrade.bin`，**只勾选「保留配置」**，不要勾「跳过与 `/rom` 相同的文件」或强制刷写。等重启完成，新系统会自动把无线迁到 `mt76`。以后 25.12 内部小版本升级就不再需要这个过渡包，直接用原生升级即可。什么？你问具体怎么操作？笔者也不知道。在 2026 年末 AI 已经足够强大，可以为你完成这项任务，笔者一次成功。

### 首次进后台的基础初始化

刷完先别急着插校园网线 `eth0`（避免 LAN 口和校园网撞段，虽然发生这件事的可能性很小）。电脑接 LAN 口打开管理页，完成以下四件事务：

1. **改后台密码和 SSH 设置**：进 **系统 → 管理权**，设置强密码，SSH 建议配好公钥后关掉密码登录。
2. **改 LAN 口网段**：进 **网络 → 接口 → LAN → 修改**，把 IPv4 地址从默认的 `192.168.1.1` 改成不那么容易冲突的段，比如 `192.168.6.1`（掩码 `255.255.255.0`），保存并应用，之后用 `192.168.6.1` 重新登录。
3. **开启 Wi-Fi**：仓库默认编译出的新固件首次启动关闭了无线，进 **网络 → 无线** 分别启用 2.4 GHz（推荐信道 11、频宽 20 MHz；想挑最干净的信道可以点 **状态 → 信道分析** 或 **无线 → 扫描**，在 1/6/11 里选邻居最少的，当然让 AI 帮你扫也行）和 5 GHz（如信道 36 / 44 / 149、频宽 80 MHz），设置好 WPA2/WPA3 密码。
4. **需要访客隔离网段则需建个 `guest`**：新建一个 `192.168.7.1/24` 接口、绑定新的 2.4 GHz SSID 并勾上「隔离客户端」，防火墙区域设为允许转发到 `wan`、拒绝进 `lan` 和路由器本机管理口。

无线配好以后在 **网络 → 无线** 里能看到 `radio0`（2.4 GHz）和 `radio1`（5 GHz）各自挂出的 SSID（主网、访客隔离网、以及后面进阶用的 F50 专网）：

![LuCI 网络 -> 无线概况：MT7981 开源 mt76 驱动下 2.4 GHz (CH11) 与 5 GHz (CH36) 双频共挂载主网、访客隔离与 F50 专网四个 AP](../images/cudy-tr3000-immortalwrt-guide/luci-wireless.webp)

配好内网和副线接口后，在 **网络 → 接口** 里看到的结构大概长这样（`lan`、`guest`、`f50lan` 三个网段各管各的，`proxywan` 对应 USB 口上的 F50）：

![LuCI 网络接口页（内网与 USB 副线部分）：lan、guest、f50lan 三个独立网段与静态地址 192.168.0.254 的 proxywan](../images/cudy-tr3000-immortalwrt-guide/luci-interfaces.webp)

做完这几步，把墙上的校园网线插进 2.5G WAN 口（`eth0`），打开认证页面登录账号，基础 IPv4 上网就通了。

---

## 第二步：校园网多拨与负载均衡（`macvlan` + `mwan3`）

如果学校单账号限速卡得比较死（像我这边晚上压力巨大的时候单线大概 25 Mbps），可以在一根网线（物理 `eth0`）上虚拟出多张网卡配合 `mwan3` 做多路负载均衡。**注意**：`mwan3` 是按连接选路，单线程下载受限于单账号带宽，但多线程下载、看视频、拉大文件或者宿舍多台设备同时用时叠加效果很明显。

### 1. 新建虚拟网卡与逻辑 WAN 口

1. 进 **网络 → 接口 → 设备**，点「添加设备配置」：
   - 设备类型选 **MAC VLAN**；
   - 基础设备选 `eth0`；
   - 模式选 **私人（VEPA / Private）**；
   - 设备名称依次建 `macvlan0`、`macvlan1`；
   - **MAC 地址**建议填常规网卡厂商前缀的单播 MAC（第二位十六进制数必须是偶数，比如 `70:85:c2:xx:xx:xx`，建议不要用类似全 `02:` 开头一看就像脚本生成的测试 MAC）。

建完以后在 **设备** 列表里能看到 `macvlan0`、`macvlan1`（类型显示为 `MAC VLAN`）以及各网桥和 `eth0`/`eth1`/`eth2`：

![LuCI 网络 -> 接口 -> 设备页：基于物理 eth0 虚拟出的 macvlan0、macvlan1，以及 br-lan / br-guest / br-f50 等网桥设备](../images/cudy-tr3000-immortalwrt-guide/luci-devices-macvlan.webp)
2. 回到 **接口** 标签页，点「添加新接口」：
   - 分别新建 `vwan1`（绑定 `macvlan0`）和 `vwan2`（绑定 `macvlan1`），协议都选 **DHCP 客户端**；
   - 在 **高级设置** 里，给 `wan`、`vwan1`、`vwan2` 分别设不同的**网关跃点（metric）**，例如 `10`、`11`、`12`（`mwan3` 要求每个 WAN 口跃点唯一，不然路由表会冲突！）；
   - 顺手把三个口的「请求 DHCP 时发送的主机名」改成普通的电脑名（如 `DESKTOP-XXXXXX`），别全留成 `ImmortalWrt`，至于原因就不必多说了嘿嘿😁；
   - 在 **防火墙设置** 里，把 `vwan1`、`vwan2` 都划进 `wan` 区域。

![LuCI 网络接口页（校园多拨与 IPv6 部分）：物理 eth0 叠加 macvlan0/macvlan1 实现三路 DHCP，wan6 通过 DHCPv6 拿到 /128 地址](../images/cudy-tr3000-immortalwrt-guide/luci-interfaces-wan.webp)

### 2. 配置 `mwan3` 等权均衡

进 **网络 → 负载均衡（MultiWAN Manager）**：

1. **接口**：分别添加 `wan`、`vwan1`、`vwan2`，勾选启用，跟踪 IP 填国内稳定可达的地址（如 `223.5.5.5`、`119.29.29.29`）。
2. **成员**：建 `wan_m1_w1`、`vwan1_m1_w1`、`vwan2_m1_w1`，跃点都填 `1`，权重都填 `1`。
3. **策略**：建一个 `balanced` 策略，把上面三个成员都加进去（如果你挂了 F50 作为校园全断时的备用线路，也可以加一个跃点更高的 `proxywan_m2_w1`）；备用成员选「默认（使用主路由表）」。

![LuCI 网络 -> MultiWAN 管理器 -> 策略页：balanced 策略将三条校园线路设为同跃点等权，proxywan_m2_w1 设更高跃点仅作断网兜底](../images/cudy-tr3000-immortalwrt-guide/luci-mwan3-policy.webp)

4. **规则**：
   - 先在最前面加一条**校内网段和内网直连规则**（目标填学校内网网段如 `10.0.0.0/8`、私网段 `172.16.0.0/12` / `192.168.0.0/16` 以及 Tailscale 段，分配策略选 `default_policy` 走主路由表，防止校内网站因为源 IP 来回变而掉登录态）；
   - 默认规则 `default_rule_v4` 分配策略选 `balanced`。

![LuCI 网络 -> MultiWAN 管理器 -> 规则页：先放行 F50 专网、Tailscale 与各私网/校园网段走 default_policy，再将普通公网流量交由 balanced 均衡](../images/cudy-tr3000-immortalwrt-guide/luci-mwan3-rule.webp)

> [!tip] `sticky` 到底需不需要关？
> 单台电脑测速上不去，八成是忘了关 `sticky`。`mwan3` 默认的 `default_rule_v4` 有时会开着粘滞模式（`sticky`），把同一台设备 600 秒内的连接全钉死在同一条线上，看着三拨全绿，实际还是单线速度。用 SSH 或在规则里把它关掉：
>
> ```bash
> uci set mwan3.default_rule_v4.sticky='0'
> uci commit mwan3 && /etc/init.d/mwan3 reload
> ```
>
> 关掉后配上国内 DoH，笔者测试阿里云镜像从晚高峰的 `442 KB/s` 直接拉到单线程 `5.57 MB/s`，6 线程并发跑到 **`31.46 MB/s`（263.9 Mbps）**。

![LuCI 状态 -> MultiWAN 管理器概览：校园三路（wan / vwan1 / vwan2）与备用线路 proxywan 全部稳定在线](../images/cudy-tr3000-immortalwrt-guide/luci-mwan3-status.webp)

### 3. 多拨之后怎么把三条线都认证上？

三条逻辑 WAN 口（`wan`、`vwan1`、`vwan2`）挂在同一个校园网二层广播域里、共用同一个网关，不补源路由的话，哪怕 `curl --interface macvlan0` 指定了网卡，回包和默认路由也经常走岔，你在浏览器里打开认证页更只会认证当前命中的**那一条线**，另外两条一直是离线状态。

1. **先补按源 IP 选路的热插拔脚本**：把下面这段保存为 `/etc/hotplug.d/iface/95-wan-source-routing`（把 `<你的校园网网关>` 换成 `ip -4 route show dev eth0` 看到的默认网关），执行 `chmod +x /etc/hotplug.d/iface/95-wan-source-routing` 并加进 `/etc/sysupgrade.conf`，之后重启或重新拨号，系统会自动给 `wan` / `vwan1` / `vwan2` 各自维护独立路由表和 `ip rule`（优先级 `500`、`511`、`512`）：

> [!example]- 展开查看：多拨同网关源路由脚本（`/etc/hotplug.d/iface/95-wan-source-routing`）
>
> ```bash file="/etc/hotplug.d/iface/95-wan-source-routing"
> #!/bin/sh
> [ "$ACTION" = "ifup" ] || [ "$ACTION" = "ifupdate" ] || [ "$ACTION" = "ifdown" ] || exit 0
>
> case "$INTERFACE" in
>     vwan*)
>         suffix="${INTERFACE#vwan}"
>         [ -n "$suffix" ] || suffix=0
>         table=$((210 + suffix))
>         pref=$((510 + suffix))
>
>         if [ "$ACTION" = "ifdown" ]; then
>             ip rule del pref "$pref" 2>/dev/null
>             ip route flush table "$table" 2>/dev/null
>             exit 0
>         fi
>
>         [ -n "$DEVICE" ] || DEVICE="macvlan$((suffix - 1))"
>         IP=$(ip -4 -o addr show dev "$DEVICE" 2>/dev/null | awk "{print \$4}" | cut -d/ -f1 | head -n1)
>         GW=$(ip -4 route show dev "$DEVICE" 2>/dev/null | awk "/default/ {print \$3}" | head -n1)
>         [ -n "$GW" ] || GW="<你的校园网网关>"
>
>         if [ -n "$IP" ]; then
>             ip route replace default via "$GW" dev "$DEVICE" table "$table" 2>/dev/null
>             ip rule del pref "$pref" 2>/dev/null
>             ip rule add from "$IP" lookup "$table" pref "$pref"
>         fi
>         ;;
>     wan)
>         [ -n "$DEVICE" ] || DEVICE="eth0"
>         IP=$(ip -4 -o addr show dev "$DEVICE" 2>/dev/null | awk "{print \$4}" | cut -d/ -f1 | head -n1)
>         if [ "$ACTION" = "ifdown" ]; then
>             ip rule del pref 500 2>/dev/null
>             exit 0
>         fi
>         if [ -n "$IP" ]; then
>             ip rule del pref 500 2>/dev/null
>             ip rule add from "$IP" lookup main pref 500
>         fi
>         ;;
> esac
> ```

2. **再用 `curl --interface` 分别测三条线各自通不通**（**别只用 `ping`**，校园网经常没认证也能 ping 通网关）：

```bash
curl --interface eth0 -I --max-time 6 https://www.baidu.com
curl --interface macvlan0 -I --max-time 6 https://www.baidu.com
curl --interface macvlan1 -I --max-time 6 https://www.baidu.com
```

3. **逐口认证 + 定时保活**：哪条线超时或 302 跳到校园认证页，就用对应网卡完成登录（手动法是在 `mwan3` 临时把电脑绑定到该口再打开网页登录；省事法是在路由器上跑适配深澜 / srun 的命令行登录工具，分别绑定 `eth0` / `macvlan0` / `macvlan1` 登录并加定时巡检）（参考笔者的仓库：[majianyu2007/nwafu-srun](https://github.com/majianyu2007/nwafu-srun)。写保活探测脚本时务必注意：一是用 HTTP 204（如 `http://connectivitycheck.platform.hicloud.com/generate_204`）代替纯 `ping`，二是可选给 `curl` 加上 `-A` 伪装成和 UA3F 一致的 Windows Edge UA，否则 UA3F 就失去了其存在的意义了。

### 4. 两个校园多拨容易踩的小坑

- **LuCI 里权重显示 `0% / 0% / 100%`**：这是上游 `luci-app-mwan3` 在 `/usr/share/rpcd/ucode/mwan3` 里的一个整除显示 Bug（先做整数 `weight / total` 再乘 `100`），底层实际均衡是正常的。用本仓库固件已经通过 `mwan3-xt.patch` 修好了，网页上会正常显示 `33% / 33% / 33%`。
- **“网关能 ping 通，但认证掉了”**：`mwan3` 默认靠 ICMP 测活。校园网经常出现 DHCP 地址还在、网关还能 ping 通，但网页认证早就掉线的情况。如果掉的恰好是首路 `wan`（`eth0`），路由器本机发出去的 DoH 请求会卡死在 `eth0` 上导致全网域名超时。稳妥做法是把 `mwan3` 跟踪方式改成 HTTP/HTTPS 探测（或者单独跑一个每 10 秒按口绑定源地址测 HTTP 204 的守护脚本），检测失效就把本机 DoH 路由切到另外两张 `macvlan`。

---

## 第三步：校园网 IPv6 配置与排坑

高校校园网的 IPv6 几乎清一色是 **DHCPv6 只下发一个 `/128` 地址，不下发前缀（PD）**。这种环境下有两条配置路线：

- **路线 A**：只让路由器本机 `wan6` 拿到公网 `/128` IPv6（用来给 Tailscale 做公网 IPv6 直连、外网低延迟连回宿舍，或者路由器自己访问 v6 资源），内网客户端保持纯 IPv4，省心、不折腾 NAT66，也避免客户端同时有 v4/v6 时跟分流打架。最重要的是防止代理 IPv6 泄露。
- **路线 B（需要内网电脑/手机也直接访问纯 IPv6 网站或跑 PT）**：给路由器配 **NAT66**，把内网设备的 ULA 地址 NAT 成路由器的公网 `/128` 出去。

### 1. 先让路由器本机拿到公网 IPv6（`wan6`）

进 **网络 → 接口**：

1. 找到 `wan6`（没有就新建一个，设备选 `@wan` 或物理 `eth0`，协议选 **DHCPv6 客户端**）：
   - **常规设置**：开机自动运行勾选，请求 IPv6 地址选 `尝试 (try)` 或 `强制 (force)`，**请求 IPv6 前缀选「已禁用」**（很多学校一旦请求前缀就会直接拒发地址）；
   - **高级设置**：取消勾选「使用对端通告的 DNS」，自定义 DNS 填清华 TUNA `2001:da8::666` 或阿里 `2400:3200::1`；勾选「使用默认网关」；
   - **防火墙设置**：加入 `wan` 区域。

![LuCI 接口 -> wan6 常规设置弹窗：协议选 DHCPv6 客户端、设备选 @wan、请求 IPv6 地址选尝试、请求 IPv6 前缀务必设为已禁用](../images/cudy-tr3000-immortalwrt-guide/luci-wan6-edit.webp)
2. 保存并应用后等几秒，正常情况下 `wan6` 会拿到一个 `2001:250:` 或 `2001:da8:` 开头的 `/128` 公网 IPv6 地址。

连上 SSH 验证一下路由器本机通不通：

```bash
ip -6 addr show dev eth0
ping -6 -c 3 2001:da8::666
curl -6 -I --max-time 8 https://mirrors.tuna.tsinghua.edu.cn/
```

> [!tip] 如果不通也不一定是你的问题
> 拿到 `2001:...` 地址但 `ping -6` 不通时：
>
> 1. **学校没发有效默认路由或 VRRP 网关 NDP 掉了**：跑 `ip -6 route show` 和 `ip -6 neigh show dev eth0` 看有没有 `default via fe80::...`。如果缺默认路由或网关邻居老掉，用下面的 hotplug 脚本在 `wan6` 每次启动时自动补一条永久邻居和源路由即可（把网关和 MAC 换成你抓到的真实值）。
> 2. 如果怎么查网关、路由、防火墙全对还是死活不通，有没有一种可能是校园网的 IPv6 本身坏掉了？还真有可能，这时试着坐和放宽，嚯嚯……

> [!example]- 展开查看：拿到 `/128` 却没有默认 IPv6 路由时的热插拔修复脚本（`/etc/hotplug.d/iface/20-campus-ipv6-gateway`）
> 先在 SSH 里用 `ip -6 neigh show dev eth0` 看一眼校园网关的 `fe80::` 链路本地地址和对应 MAC（西农宿舍校园网常见 VRRP 网关为 `fe80::200:5eff:fe00:101` / `00:00:5e:00:01:01`），然后新建 `/etc/hotplug.d/iface/20-campus-ipv6-gateway` 并 `chmod +x`（别忘加进 `/etc/sysupgrade.conf`）：
>
> ```bash file="/etc/hotplug.d/iface/20-campus-ipv6-gateway"
> #!/bin/sh
> case "$ACTION:$INTERFACE" in
> 	ifup:wan|ifupdate:wan|ifup:wan6|ifupdate:wan6) ;;
> 	*) exit 0 ;;
> esac
>
> DEV="$(ifstatus wan6 2>/dev/null | jsonfilter -e '@.l3_device')"
> [ -n "$DEV" ] || DEV="$(ifstatus wan 2>/dev/null | jsonfilter -e '@.l3_device')"
> [ -n "$DEV" ] || exit 0
>
> GATEWAY='fe80::200:5eff:fe00:101'
> ip -6 neigh replace "$GATEWAY" lladdr 00:00:5e:00:01:01 nud permanent dev "$DEV"
>
> ADDR="$(ifstatus wan6 2>/dev/null | jsonfilter -e '@["ipv6-address"][0].address')"
> [ -n "$ADDR" ] || exit 0
> ip -6 route replace default from "$ADDR/128" via "$GATEWAY" dev "$DEV" metric 4096
> ```

### 2. 升到 OpenWrt / ImmortalWrt 25.12 拿不到 IPv6？看看是不是 `IAID=1`

如果你刷的是新版 25.12，发现按上面配完 `wan6` 死活拿不到地址，八成踩中了校园 DHCPv6 服务器的奇葩实现。

新版 `odhcp6c` 会根据接口名哈希算一个大整数当 IAID（比如 `2711991250`），但部分校园网 DHCPv6 服务器根本不管你发了什么，雷打不动只回 `IA_NA 1`；新版客户端校验又很严格，发现 IAID 对不上直接把回复丢了。

解决思路是不关客户端校验，只给 `eth0` 改回请求 `IAID=1`（仓库里的 `firmware/board/950-campus-iaid.patch` 已经打进镜像，自己编译时加上就行）：

```c file="firmware/board/950-campus-iaid.patch"
ifname_hash_iaid = dhcpv6_generate_iface_iaid(ifname); // [!code --]
ifname_hash_iaid = !strcmp(ifname, "eth0") ? 1 : dhcpv6_generate_iface_iaid(ifname); // [!code ++]
```

### 3. 路线 A（内网纯 IPv4）与路线 B（NAT66）怎么选配

- **如果你选路线 A（只留路由器本机公网 IPv6，内网设备纯 IPv4）**：
  1. 在 **网络 → 接口 → LAN → 编辑 → DHCP 服务器 → IPv6 设置** 里，把 RA 服务、DHCPv6 服务、NDP 代理全设为 **已禁用**（`guest` 也一样），再加一条防火墙规则拒绝 `lan -> wan` 的 IPv6 转发：

```bash file="route-a-lan-ipv4-only.sh"
uci set dhcp.lan.ra='disabled'
uci set dhcp.lan.dhcpv6='disabled'
uci set dhcp.lan.ndp='disabled'
uci commit dhcp && /etc/init.d/odhcpd restart

uci set firewall.block_lan_ipv6=rule
uci set firewall.block_lan_ipv6.name='Block-LAN-IPv6-WAN'
uci set firewall.block_lan_ipv6.src='lan'
uci set firewall.block_lan_ipv6.dest='wan'
uci set firewall.block_lan_ipv6.family='ipv6'
uci set firewall.block_lan_ipv6.proto='all'
uci set firewall.block_lan_ipv6.target='REJECT'
uci commit firewall && /etc/init.d/firewall reload
```

  2. 在第四步配好 AdGuardHome 后，往「过滤器 → 自定义过滤规则」里加一条只针对内网客户端的 `AAAA` 屏蔽规则（这样路由器本机 `127.0.0.1` / `::1` 查 IPv6 不受影响，内网设备也不会拿到不可达的 AAAA 地址傻等超时）：

```text file="agh-client-aaaa-filter.txt"
||*^$dnstype=AAAA,dnsrewrite=NOERROR;;,client=192.168.6.0/24|192.168.7.0/24|100.64.0.0/10|fd7a:115c:a1e0::/48
```

- **如果你选路线 B（想让内网设备也直接上 IPv6，配 NAT66）**：确保上面路由器本机 `ping -6 2001:da8::666` 通了之后，按下面四步走：

1. **改全局 ULA 前缀**：进 **网络 → 接口 → 全局网络选项**，把默认的 `fdxx:...::/48` 改成 `dd` 开头的 `/64`（例如 `dd12:3456:789a::/64`）。原因是很多操作系统看到 `fd00::/8` 私网地址会默认降级优先级，只走 IPv4 不走 IPv6。（顺便这个页面最下面还能一起配后面第七步用到的「数据包引导」和「RPS 流量导向」。）

![LuCI 网络 -> 接口 -> 全局网络选项：在此修改 IPv6 ULA 前缀，同时页面底部可开启跨 CPU 数据包引导与 RPS 流量导向](../images/cudy-tr3000-immortalwrt-guide/luci-global-ula.webp)

2. **配 LAN 的 DHCPv6/RA**：进 **网络 → 接口 → LAN → 编辑 → DHCP 服务器 → IPv6 设置**：
   - RA 服务：**服务器模式**；
   - DHCPv6 服务：**服务器模式**；
   - NDP 代理：**已禁用**；
   - 把上面两项切到服务器模式后，页面上方会多出 **DHCPv6 设置** 和 **IPv6 RA 设置** 两个子标签页，切进去分别把 DHCPv6 模式设为「无状态的 + 有状态的」、勾选「总是通告默认路由」和「启用 SLAAC」，通告的 IPv6 DNS 填 `2001:da8::666`。

![LuCI LAN 接口 -> DHCP 服务器 -> IPv6 设置演示：将 RA 服务与 DHCPv6 服务均设为「服务器模式」后，即可展开配置 DHCPv6 与 IPv6 RA 细节](../images/cudy-tr3000-immortalwrt-guide/luci-lan-dhcp-ipv6-demo.webp)
3. **打开内核 IPv6 转发与 `accept_ra`**：编辑 `/etc/sysctl.conf`（或 `/etc/sysctl.d/99-ipv6-nat.conf`）加上：

```ini file="/etc/sysctl.d/99-ipv6-nat.conf"
net.ipv6.conf.default.forwarding = 2
net.ipv6.conf.all.forwarding = 2
net.ipv6.conf.default.accept_ra = 2
net.ipv6.conf.all.accept_ra = 2
```

4. **防火墙开 IPv6 NAT（fw4 / nftables）**：22.03 以后 OpenWrt 默认用 `fw4`（`nftables`），不用再装老旧的 `kmod-ipt-nat6`。直接去 **网络 → 防火墙 → 区域 → `wan` → 修改 → 高级设置** 勾选 **IPv6 动态伪装（Masquerading）**，或者在 `/etc/nftables.d/60-nat66.nft` 写一条：

```text file="/etc/nftables.d/60-nat66.nft"
chain srcnat_wan6 {
    type nat hook postrouting priority srcnat; policy accept;
    oifname "eth0" masquerade
}
```

保存后电脑断开重连 Wi-Fi，去 `https://test-ipv6.com/`（记得先关电脑上的代理软件）测一下，看到 10/10 就齐活了。

> [!caution] 校园网改 IPv6 `hoplimit` 千万别挂在 `postrouting`！
> 如果你配了修改 IPv6 `hoplimit=64` 的 `nftables` 规则，**务必挂在 `hook forward`，绝对不要挂在 `hook postrouting`**！先前我贪省事挂在 `postrouting`，结果把路由器本机发出的 ICMPv6 NDP（协议强制要求 `255`）和 DHCPv6（要求 `1`）全改成了 `64`，校园网关直接把报文全丢了，路由器 IPv6 瞬间失联。改成下面这份 `hook forward` 只管转发流量、零误伤本机控制报文（如果之前已经建过 `postrouting` 同名链，先 `nft delete chain inet fw4 user_ipv6_hoplimit` 再 `fw4 reload`，然后给 `odhcp6c` 发个 `SIGUSR1` 马上恢复）：
>
> ```text file="/etc/nftables.d/30-ipv6-hoplimit.nft"
> chain user_ipv6_hoplimit {
>     type filter hook forward priority mangle; policy accept;
>     oifname { "eth0", "macvlan0", "macvlan1" } meta nfproto ipv6 counter ip6 hoplimit set 64
> }
> ```

---

## 第四步：AdGuardHome 接管 53 端口 + dnsmasq 分工

OpenWrt 装 AdGuardHome 常见有两种接法：

- **懒人接法**：`dnsmasq` 继续听 `53`，把上游转发给 `127.0.0.1:5335` 的 AdGuardHome。缺点是 AdGuardHome 后台里所有请求全显示来自 `127.0.0.1`，根本看不出宿舍哪台设备在后台疯狂发请求。
- **推荐接法**：**AdGuardHome 直接监听 `[::]:53`，`dnsmasq` 退到 `5353` 专职管 DHCPv4、`.lan` 本地域名和私网 PTR 反查**。

### 具体配置步骤

1. 先把 `dnsmasq` 挪到 `5353` 端口，**同时显式补上 DHCP Option 6**：

> [!warning] 这一步漏掉的话，续租就会直接断网
> `dnsmasq` 只要发现自己监听的不是 `53` 端口，就**不会**在 DHCP 应答里自动下发 DNS 服务器地址（Option 6）。当时刚切完，局域网内所有设备一续租全报 `ERR_INTERNET_DISCONNECTED`。一定把下面这几条 `uci` 一起执行完：

```bash file="move-dnsmasq-to-5353.sh"
uci set dhcp.@dnsmasq[0].port='5353'
uci set dhcp.@dnsmasq[0].localuse='1'
uci set dhcp.@dnsmasq[0].noresolv='1'
uci add_list dhcp.lan.dhcp_option='6,192.168.6.1'
# 如果建了 guest 访客网，顺手也补上
uci add_list dhcp.guest.dhcp_option='6,192.168.7.1'
uci commit dhcp && /etc/init.d/dnsmasq restart
```

不想敲命令的话，也可以直接在 **网络 → 接口 → LAN → 编辑 → DHCP 服务器 → 常规设置** 里的「DHCP 选项」填上 `6,192.168.6.1`：

![LuCI LAN 接口 -> DHCP 服务器 -> 常规设置：在「DHCP 选项」中显式填入 6,192.168.6.1，确保 dnsmasq 退居 5353 端口后仍下发路由器 DNS](../images/cudy-tr3000-immortalwrt-guide/luci-lan-dhcp-opt6.webp)

2. 打开 AdGuardHome 管理界面（默认 `:3000`），把 DNS 监听端口改为 `53`；
3. 在 **设置 → DNS 设置** 里按下面分工填上游：
   - **上游 DNS 服务器**：填国内加密 DoH，比如阿里双节点 `https://223.5.5.5/dns-query` 和 `https://223.6.6.6/dns-query`，选「并行请求」；**不要填明文全局备用 DNS**；
   - **校内域名条件转发**：把学校内网后缀（以及 `.lan`、本机反查）指定给学校内网 DNS 或 `127.0.0.1:5353`，格式类似：

```text file="agh-upstream-example.txt"
[/lan/]127.0.0.1:5353
[/6.168.192.in-addr.arpa/]127.0.0.1:5353
[/edu.cn/]<你的校园网DNS_1> <你的校园网DNS_2>
https://223.5.5.5/dns-query
https://223.6.6.6/dns-query
```

   - **Bootstrap DNS**：填 `223.5.5.5`、`223.6.6.6`；
   - **私有反向 DNS 解析器**：填 `127.0.0.1:5353`，这样后台客户端列表就能自动把 IP 解析成设备名。

![AdGuardHome DNS 设置页：并行请求、条件上游文件、阿里 DoH Bootstrap 以及启用私有反向 DNS 解析](../images/cudy-tr3000-immortalwrt-guide/agh-dns-settings.webp)

4. **验收**：在电脑终端跑 `nslookup www.baidu.com 192.168.6.1` 看能否正常返回，同时切回 AdGuardHome 仪表盘，确认「客户端排行」里已经能看到各设备的真实内网 IP 和主机名（如 `192.168.6.x`），不再清一色全是 `127.0.0.1`：

![AdGuardHome 仪表盘：接管 53 端口后，后台能直接按真实内网 IP 和 .lan 主机名统计每台设备的查询与拦截情况](../images/cudy-tr3000-immortalwrt-guide/agh-dashboard.webp)

5. **可选加固（拦截私自写死公共 DNS 的设备）**：有些手机 App 或智能家居会无视 DHCP Option 6，硬编码直连 `114.114.114.114:53` 或 `8.8.8.8:53`。在 **网络 → 防火墙 → 端口转发** 里加一条规则把 `lan`（及 `guest`）的 TCP/UDP `53` 端口全部劫持回 `192.168.6.1:53` ：

```bash file="redirect-lan-dns53.sh"
uci add firewall redirect
uci set firewall.@redirect[-1].name='Redirect-LAN-DNS'
uci set firewall.@redirect[-1].src='lan'
uci set firewall.@redirect[-1].proto='tcp udp'
uci set firewall.@redirect[-1].src_dport='53'
uci set firewall.@redirect[-1].dest_ip='192.168.6.1'
uci set firewall.@redirect[-1].dest_port='53'
uci set firewall.@redirect[-1].target='DNAT'
uci commit firewall && /etc/init.d/firewall reload
```

> [!example]- 展开查看：校园出口禁止明文 53 / 快速拒绝外部 853（DoT/DoQ）的 nftables 规则
> 把下面这段存成 `/etc/nftables.d/61-cudy-dns-guard.nft` 后执行 `fw4 check && /etc/init.d/firewall reload`（把 `<校园DNS_1>` 和 `<校园DNS_2>` 换成你学校的真实内网 DNS）：
>
> ```text file="/etc/nftables.d/61-cudy-dns-guard.nft"
> chain cudy_dot_fast_reject {
>     type filter hook forward priority filter - 2; policy accept;
>     oifname { "eth0", "macvlan0", "macvlan1" } meta l4proto tcp th dport 853 counter reject with tcp reset
>     oifname { "eth0", "macvlan0", "macvlan1" } meta l4proto udp th dport 853 counter reject with icmpx admin-prohibited
> }
>
> chain cudy_dns_egress_guard {
>     type filter hook postrouting priority -2; policy accept;
>     meta iif 0 ip daddr { <校园DNS_1>, <校园DNS_2> } meta l4proto { tcp, udp } th dport 53 counter return
>     oifname { "eth0", "macvlan0", "macvlan1" } meta l4proto { tcp, udp } th dport 53 counter drop
>     oifname { "eth0", "macvlan0", "macvlan1" } meta l4proto { tcp, udp } th dport 853 counter drop
> }
> ```

---

## 第五步：UA3F 校园网兼容设置

如果你的宿舍网络需要搭配 UA3F 处理明文 HTTP 请求头，默认配置直接开很容易把日常软件搞抽风，建议按下面四点调一下：

1. **接管端口收窄为仅 TCP `80`，放过 `8080`**：很多 App 或内网服务走 `8080` 并不是普通浏览器 HTTP，放过 `8080` 让它走原生转发稳得多。
2. **模式选 `RULE`，别用 `GLOBAL`**：在 UA3F 配置里把 `rewrite_mode` 改为 `RULE`（页面上显示为「规则判定」），并把默认占位符 `"FFF"` 替换成正常的 Windows Edge UA 字符串。这样内置的微信（`MicroMessenger Client`）、B 站客户端、Steam 三条 `DIRECT` 放行规则才会真正生效，刷视频和登游戏不再抽风。

![LuCI 服务 -> UA3F 常规配置：采用 TPROXY 模式监听 1080 端口，重写策略设为「规则判定」兼容主流客户端](../images/cudy-tr3000-immortalwrt-guide/luci-ua3f.webp)

切到旁边的 **重写规则** 标签页，能看到默认的规则顺序（`ua-check` 测试站走 `REPLACE`，微信、B 站客户端、Steam 走 `DIRECT` 直接放行）：

![LuCI 服务 -> UA3F 重写规则页：微信 (MicroMessenger Client)、B 站等客户端匹配 DIRECT 放行，其余普通 HTTP 流量再进行 UA 重写](../images/cudy-tr3000-immortalwrt-guide/luci-ua3f-rules.webp)

3. **校园内网 `10.0.0.0/8` 的非 80 端口与路由器本机 `OUTPUT` 别被误劫持**：
   - 写非 HTTP 旁路时，不要把 `10.0.0.0/8` 整个放进跳过排除集，不然连校内服务器（比如 `10.x.x.x:2222` SSH）会被拐进 `127.0.0.1:1080` TPROXY，日志刷满 `splice: connection reset by peer`；
   - 路由器自己发起的 HTTPS 流量（比如 AdGuardHome DoH、Tailscale 控制面）默认也会撞进 `UA3F OUTPUT` 链，实测会把单次 DoH 握手拖慢到 `0.85–1.59s`，在 `UA3F OUTPUT` 首部补一条 `tcp dport != { 80, 8080 } return` 。
4. **开了 `mwan3` 时补齐 `mark` 兼容和出口防检测三件套**：
   - UA3F 默认挂在 `priority 20`，冷启动时容易跟 `mwan3` 抢标记位触发自代理回环，需要用 `50-ua3f-mwan3-compat.nft` 在 `OUTPUT` priority `19` / `21` 前后暂存并恢复 `mwan3` 标记位；
   - 针对 `src_valid_mark=1` 下局域网 HTTP 触发反向路径校验失败的问题，给 `fwmark 0x1c9` 补一条发往 LAN/Guest 网段查 `main` 表的高优先级 `ip rule`（优先级放在 UA3F 本地规则之前，如 `pref 445`）；
   - 如果想把校园出口的终端特征（IPv4 TTL、TCP Timestamp、NTP 时钟偏移）一块收拾干净，把下面这四份文件扔进 `/etc/nftables.d/` 后跑 `fw4 check && /etc/init.d/firewall reload`（并顺手加进 `/etc/sysupgrade.conf`）即可：

> [!example]- 展开查看：校园防检测补齐与 UA3F / mwan3 兼容规则（4 份 nft 文件 + 1 条 `ip rule`）
>
> ```text file="/etc/nftables.d/10-ttl.nft"
> chain user_ipv4_ttl {
>     type filter hook postrouting priority mangle; policy accept;
>     oifname { "eth0", "macvlan0", "macvlan1" } meta nfproto ipv4 counter ip ttl set 64
> }
> ```
>
> ```text file="/etc/nftables.d/35-campus-tcp-ts.nft"
> chain campus_strip_tcp_ts {
>     type filter hook postrouting priority mangle; policy accept;
>     oifname { "eth0", "macvlan0", "macvlan1" } tcp flags syn / syn,rst counter reset tcp option timestamp
> }
> ```
>
> ```text file="/etc/nftables.d/20-ntp-force-local.nft"
> # 把局域网设备发往外网的 UDP 123 校时请求劫持到路由器本地 sysntpd，统一时钟偏移
> chain ntp_force_local {
>     type nat hook prerouting priority dstnat - 1; policy accept;
>     ip saddr 192.168.6.0/24 ip daddr != { 0.0.0.0/8, 127.0.0.0/8, 192.168.0.0/16 } udp dport 123 counter redirect to :123
> }
> ```
>
> ```text file="/etc/nftables.d/50-ua3f-mwan3-compat.nft"
> # 在 UA3F priority 20 匹配 0xc9 前后暂存并从 conntrack 恢复 mwan3 标记位，防止冷启动自代理回环
> chain ua3f_mwan3_pre_output {
>     type route hook output priority 19; policy accept;
>     meta mark & 0xffffc1ff == 0x000000c9 counter meta mark set meta mark & 0xffffc1ff
> }
>
> chain ua3f_mwan3_post_output {
>     type route hook output priority 21; policy accept;
>     meta mark & 0xffffc1ff == 0x000000c9 counter meta mark set ct mark & 0x00003e00 | 0x000000c9
> }
> ```
>
> 开了 `src_valid_mark=1` 且使用 TPROXY 模式时，再给局域网段补一条客户端路由规则（防止 `0x1c9` 标在反向路径校验时落空，记得写入开机脚本或 `uci` 规则）：
>
> ```bash
> ip -4 rule add pref 445 to 192.168.6.0/24 fwmark 0x1c9 lookup main
> ```

---

## 第六步（进阶选配）：USB 挂中兴 F50 选择性分流 + Tailscale 远程回“家”

如果你只追求稳定用校园网，上面五步已经收工了。下面这一节是给同样想折腾**“副路由蜂窝分流 + 外网远程连回宿舍”**的同学留的架构参考。

### 整体思路：为什么不在 TR3000 上直接跑 OpenClash

我之前把四种常见方案都试过或算过账：

- **全量海外代理（`geolocation-!cn`）**：两万七千多条域名，把微软、苹果和各种开源镜像全塞进流量卡，F50 每月流量根本扛不住，笔者每月 235G 流量甚至也显得捉襟见肘……
- **TR3000 本机再起一套 Mihomo / OpenClash**：512 MB 内存跑两个重型 Go 服务再加上代理内核太紧巴，还总是跟 `mwan3`、UA3F 抢标记位打架；
- **真实 IP 写入 `dnsmasq nftset`**：共享 CDN 很容易误伤国内直连站点，DNS TTL 和 nft 超时也经常不同步。

最后选的是**主副分工 + 选择性 Fake-IP**：

```mermaid
flowchart LR
    DEV["主网 / 访客 / Tailscale<br/>IPv4 流量"] --> SPLIT["Cudy nftables (table inet cudy_split)<br/>命中 Fake-IP 198.18.0.0/16<br/>或精选 CIDR -> 打标 0x01000000"]
    SPLIT -->|"未命中"| CAMPUS["UA3F -> mwan3 -> 校园网三路直连"]
    SPLIT -->|"命中"| T200["ip rule 查路由表 200<br/>default via 192.168.0.1 dev eth2<br/>兜底 unreachable default"]
    T200 -->|"eth2 在线"| F50["中兴 F50 (Mihomo TPROXY :7893)"]
    T200 -->|"eth2 掉线"| DROP["宁可断开，绝不漏回校园网"]
```

核心逻辑唯三：

1. **域名精挑细选（约 4,875 条）**：以 `Loyalsoldier` 的 `gfw.txt` 为底，按需并入海外 AI（`category-ai-!cn`）、跨境支付（Stripe / Link / Wise / PayPal，避开国内 `paypal.cn`）、Apple Intelligence、流媒体和 Google Play 接口，同时剔掉夹带的 13 个共享遥测域名；再补上 Telegram、Cloudflare 和境外公共 DNS 共 33 条 IPv4 CIDR。这些域名在 AdGuardHome 里条件转发给 F50 的 Mihomo DNS（`192.168.0.1:1053`），命中后返回 `198.18.0.0/16` Fake-IP。
2. **独立 nftables 表 + 路由表 200 防漏流**：单独建 `table inet cudy_split`（不随 `fw4` 重载被清空），挑一个和 `UA3F`（`0x1c9`）、`mwan3`（`0x3e00`）、`Tailscale`（`0xff0000`）完全不重叠的标记位 `0x01000000`，配合表 200 里的 `unreachable default metric 32767` 做断线兜底。写 `classify` 链时一定记得**回复方向（`ct direction reply`）要清掉分流标记位**，不然回包会被重新拐回 `eth2`：

```bash file="/usr/libexec/cudy-split-nft.lua"
chain classify {
    type filter hook prerouting priority -140; policy accept;
    meta nfproto != ipv4 return
    ct direction reply meta mark set meta mark & 0xfeffffff return # [!code highlight]
    iifname != { "br-lan", "br-guest", "tailscale0" } return
    ct direction != original return
    ip daddr @exempt4 return
    ct mark & 0x01000000 != 0 meta mark set meta mark | 0x01000000 counter return
    ip daddr @apns4 tcp dport @apns_ports ct mark set ct mark | 0x01000000 meta mark set meta mark | 0x01000000 counter return
    ip daddr @gfw_fake ct mark set ct mark | 0x01000000 meta mark set meta mark | 0x01000000 counter return
    ip daddr @special4 ct mark set ct mark | 0x01000000 meta mark set meta mark | 0x01000000 counter return
}
```

3. **独立专网 Wi-Fi（`192.168.8.0/24`）**：偶尔有设备想整机走 F50，直接由 TR3000 另发一个 5 GHz SSID 走表 200。注意这个专网的客户端网关是 Cudy 自己的 **`192.168.8.1`**，而不是 F50 的 `192.168.0.1`（两个不在同一个二层网段，改错则会失联）。另外我把手机的 APNs（苹果 5 个 IPv4 段的 TCP `5223`/`443`）和 FCM 推送在 F50 规则最前面单独指给了代理自动测速组，手动切节点时不会把推送长连接一起踢断。

### 中兴 F50 端具体怎么配

前面讲的都是 Cudy 主路由怎么把流量导给 `eth2`，真正负责解析 Fake-IP 和出站代理的是 USB 口上挂着的那台中兴 F50。很多同学买了 F50 不知道从哪下手，这里把 F50 这一侧的完整配置理清楚：

#### 0. 安装UFI-TOOLS

参考：[kanoqwq/UFI-TOOLS](https://github.com/kanoqwq/UFI-TOOLS)

#### 1. 让 Cudy 识别 F50、固定互联地址并建好策略表 200

先把 Cudy 和 F50 的底层连通打通：

- **确认 USB 网卡驱动已装**：本仓库固件已内置 `kmod-usb-net-cdc-ether` 和 `kmod-usb-net-rndis`；如果用别的固件插上 F50 后 `ip link` 里看不到 `eth2`，先执行 `apk add kmod-usb-net-cdc-ether kmod-usb-net-rndis`（24.10 用 `opkg install`）。
- **在 F50 后台（UFI-TOOLS → 内网设置）**把 DHCP IP 池收窄到 `192.168.0.2 – 192.168.0.253`，空出 `.254`；
- **在 Cudy 上新建 `proxywan` 接口（静态 `192.168.0.254/24`）+ 路由表 200（带 `unreachable` 兜底）**：

```bash file="setup-proxywan-and-table200.sh"
# 1. Cudy 侧固定 eth2 静态地址为 .254（网关指 F50 .1，跃点设 20 低于校园三口）
uci set network.proxywan=interface
uci set network.proxywan.proto='static'
uci set network.proxywan.device='eth2'
uci set network.proxywan.ipaddr='192.168.0.254'
uci set network.proxywan.netmask='255.255.255.0'
uci set network.proxywan.gateway='192.168.0.1'
uci set network.proxywan.metric='20'
uci add_list firewall.@zone[1].network='proxywan' # 加入 wan 防火墙区域（请先 uci show firewall 确认 wan 的索引）

# 2. 建策略路由表 200（含 eth2 掉线时的 unreachable 硬兜底，绝不漏回校园网）
uci add network route
uci set network.@route[-1].interface='proxywan'
uci set network.@route[-1].target='0.0.0.0/0'
uci set network.@route[-1].gateway='192.168.0.1'
uci set network.@route[-1].table='200'

uci add network route
uci set network.@route[-1].interface='loopback'
uci set network.@route[-1].target='0.0.0.0/0'
uci set network.@route[-1].type='unreachable'
uci set network.@route[-1].metric='32767'
uci set network.@route[-1].table='200'

# 3. 命中分流标记 0x01000000 的包查表 200；F50 专网 192.168.8.0/24 整段查表 200
uci add network rule
uci set network.@rule[-1].mark='0x01000000/0x01000000'
uci set network.@rule[-1].lookup='200'
uci set network.@rule[-1].priority='450'

uci add network rule
uci set network.@rule[-1].src='192.168.8.0/24'
uci set network.@rule[-1].lookup='200'
uci set network.@rule[-1].priority='998'

uci commit network && uci commit firewall
/etc/init.d/network reload && /etc/init.d/firewall reload
```

> [!example]- 展开查看：顺手建好独立的 F50 专网接口 `f50lan`（`192.168.8.1/24`）与隔离防火墙区域
> 如果想多发一个整机直走 F50 的 5 GHz SSID，先建好 `br-f50` 网桥、`f50lan` 接口、独立 DHCP（直接下发公共 DNS，**不走** Cudy AdGuardHome，避免跟主网分流互串）和隔离防火墙区域（只允许拿 DHCP 和往 `wan` 转发，禁止访问 `lan` 和路由器后台），再去 **网络 → 无线** 新建 SSID 绑定到 `f50lan` 即可：
>
> ```bash file="setup-f50lan.sh"
> uci set network.br_f50=device
> uci set network.br_f50.name='br-f50'
> uci set network.br_f50.type='bridge'
>
> uci set network.f50lan=interface
> uci set network.f50lan.proto='static'
> uci set network.f50lan.device='br-f50'
> uci set network.f50lan.ipaddr='192.168.8.1'
> uci set network.f50lan.netmask='255.255.255.0'
> uci set network.f50lan.delegate='0'
>
> uci set dhcp.f50lan=dhcp
> uci set dhcp.f50lan.interface='f50lan'
> uci set dhcp.f50lan.start='100'
> uci set dhcp.f50lan.limit='100'
> uci set dhcp.f50lan.leasetime='12h'
> uci set dhcp.f50lan.ra='disabled'
> uci set dhcp.f50lan.dhcpv6='disabled'
> uci set dhcp.f50lan.ndp='disabled'
> uci add_list dhcp.f50lan.dhcp_option='6,223.5.5.5,119.29.29.29'
>
> uci set firewall.f50=zone
> uci set firewall.f50.name='f50'
> uci set firewall.f50.input='REJECT'
> uci set firewall.f50.output='ACCEPT'
> uci set firewall.f50.forward='REJECT'
> uci add_list firewall.f50.network='f50lan'
>
> uci set firewall.f50_wan=forwarding
> uci set firewall.f50_wan.src='f50'
> uci set firewall.f50_wan.dest='wan'
>
> uci set firewall.f50_dhcp=rule
> uci set firewall.f50_dhcp.name='Allow-F50-DHCP'
> uci set firewall.f50_dhcp.src='f50'
> uci set firewall.f50_dhcp.proto='udp'
> uci set firewall.f50_dhcp.dest_port='67'
> uci set firewall.f50_dhcp.family='ipv4'
> uci set firewall.f50_dhcp.target='ACCEPT'
>
> uci commit network && uci commit dhcp && uci commit firewall
> /etc/init.d/network reload && /etc/init.d/dnsmasq restart && /etc/init.d/firewall reload
> ```

> [!example]- 展开查看：把分流规则落地成最小可运行的 `/etc/nftables.d/60-cudy-split.nft`
> 如果不想手写整套 Lua 脚本，可以先放下面这份最简 nftables 规则到 `/etc/nftables.d/60-cudy-split.nft`（再在 AdGuardHome 条件上游里把需要分流的域名指向 `192.168.0.1:1053`），跑 `fw4 check && /etc/init.d/firewall reload` 就能直接跑通选择性 Fake-IP 分流：
>
> ```text file="/etc/nftables.d/60-cudy-split.nft"
> set cudy_exempt4 {
>     type ipv4_addr; flags interval;
>     elements = { 10.0.0.0/8, 100.64.0.0/10, 127.0.0.0/8, 169.254.0.0/16, 172.16.0.0/12, 192.168.0.0/16, 224.0.0.0/4 }
> }
>
> set cudy_gfw_fake {
>     type ipv4_addr; flags interval;
>     elements = { 198.18.0.0/16 }
> }
>
> chain cudy_split_classify {
>     type filter hook prerouting priority -140; policy accept;
>     meta nfproto != ipv4 return
>     ct direction reply meta mark set meta mark & 0xfeffffff return
>     iifname != { "br-lan", "br-guest", "tailscale0" } return
>     ct direction != original return
>     ip daddr @cudy_exempt4 return
>     ct mark & 0x01000000 != 0 meta mark set meta mark | 0x01000000 return
>     ip daddr @cudy_gfw_fake ct mark set ct mark | 0x01000000 meta mark set meta mark | 0x01000000 return
> }
>
> chain cudy_split_forward_guard {
>     type filter hook forward priority -1; policy accept;
>     meta nfproto ipv4 ip daddr @cudy_gfw_fake oifname != "eth2" counter drop
> }
> ```
>
> 如果同时开了 UA3F，别忘了在 `UA3F` 的 `PREROUTING` 链最前面确保 `br-f50` 和 `meta mark & 0x01000000 != 0` 直接 `return`，避免代理流量被送进 UA3F。

![中兴 F50 UFI-TOOLS 内网设置：网关 192.168.0.1，将 DHCP IP 池限制在 192.168.0.2 至 192.168.0.253，把 .254 专门留给 Cudy 的 USB 静态口](../images/cudy-tr3000-immortalwrt-guide/f50-ufi-lan.webp)

这样以后每次重启，Cudy 和 F50 之间永远是固定一对 `192.168.0.254 <-> 192.168.0.1`，不会因为 DHCP 漂移导致规则拉取或监控卡片断联。

#### 2. 在 F50 上跑 Mihomo（UFI-TOOLS 插件 + 选择性 Fake-IP）

F50 底层是 Android，一般借助社区现成的 **UFI-TOOLS**（默认端口 `:2333`）管理 5G 锁网、USB 上网模式（保持 `自动` 即可），并在插件页直接安装/启停「猫猫（Mihomo）」内核与开机自启（建议点「更新内核」升到支持 XHTTP 等新协议的较新版本）：

![中兴 F50 UFI-TOOLS v4.1.6 后台：集中管理 5G 锁网、USB 上网模式、内网设置，以及 Mihomo 插件的开机自启与内核更新](../images/cudy-tr3000-immortalwrt-guide/f50-ufi-tools.webp)

核心配置文件 `/data/clash/Proxy/config.yaml`（记得同步改模板 `/data/clash/Tools/template.yaml`，不然重启会被插件覆写！）最关键的是下面这几段：

```yaml file="f50-mihomo-core-snippet.yaml"
mode: rule
allow-lan: true
bind-address: "*"
mixed-port: 7890          # 供路由器规则更新脚本走代理拉 GitHub
tproxy-port: 7893         # 接收 Cudy 经 eth2 转发过来的透明流量
external-controller: 0.0.0.0:7788 # 记得配强 secret，别用默认弱密码！

profile:
  store-selected: true
  store-fake-ip: true     # 持久化 Fake-IP 映射，别每天清空数据库

dns:
  enable: true
  listen: 0.0.0.0:1053    # Cudy AdGuardHome 条件转发目标
  ipv6: false
  enhanced-mode: fake-ip
  fake-ip-range: 198.18.0.1/16
  # 核心：用 whitelist / 规则模式做「选择性 Fake-IP」，只对需要代理的域名发假 IP
  fake-ip-filter-mode: whitelist
  fake-ip-filter:
    - "rule-set:gfw"
  respect-rules: true
  proxy-server-nameserver:
    - https://223.5.5.5/dns-query#DIRECT
    - https://223.6.6.6/dns-query#DIRECT
  nameserver:
    - https://1.1.1.1/dns-query#选择节点&disable-ipv6=true
    - https://8.8.8.8/dns-query#选择节点&disable-ipv6=true

rule-providers:
  # 方式 A：直接从 Cudy 绑定在 USB 口的本地 uhttpd 拉取，保证两端规则 100% 同版本
  # 方式 B：如果你没在 Cudy 上跑本地规则发布，直接把下面两个 url 换成上游规则集地址（如 Loyalsoldier 的 gfw.txt）即可
  gfw:
    type: http
    behavior: domain
    format: text
    url: "http://192.168.0.254:9088/gfw.list"
    path: ./ruleset/gfw.list
    interval: 86400
  specialip:
    type: http
    behavior: ipcidr
    format: text
    url: "http://192.168.0.254:9088/cidr.list"
    path: ./ruleset/cidr.list
    interval: 86400
```

> [!example]- 展开查看：上面 `:9088` 本地规则服务是怎么在 Cudy 上跑起来的？
> 如果想用方式 A 让 Cudy 和 F50 共享完全同一份 `gfw.list` / `cidr.list`，在 Cudy 上起一个只监听 `192.168.0.254:9088` 的轻量 `uhttpd` 实例（`/etc/init.d/cudy-split-rules`）并只在防火墙放行来自 `192.168.0.1` 的请求即可（对外网和校园口完全不可见）：
>
> ```bash file="/etc/init.d/cudy-split-rules"
> #!/bin/sh /etc/rc.common
> START=94
> STOP=16
> USE_PROCD=1
> start_service() {
>     [ -s /etc/cudy-split/published/gfw.list ] || return 1
>     procd_open_instance
>     procd_set_param command /usr/sbin/uhttpd -f -p 192.168.0.254:9088 -h /etc/cudy-split/published -D -t 10 -T 10
>     procd_set_param respawn 3600 5 0
>     procd_close_instance
> }
> ```
>
> ```bash file="allow-f50-rules-9088.sh"
> uci set firewall.cudy_split_rules=rule
> uci set firewall.cudy_split_rules.name='Cudy-Split-Rules-From-F50'
> uci set firewall.cudy_split_rules.src='wan'
> uci set firewall.cudy_split_rules.src_ip='192.168.0.1'
> uci set firewall.cudy_split_rules.dest_ip='192.168.0.254'
> uci set firewall.cudy_split_rules.proto='tcp'
> uci set firewall.cudy_split_rules.dest_port='9088'
> uci set firewall.cudy_split_rules.family='ipv4'
> uci set firewall.cudy_split_rules.target='ACCEPT'
> uci commit firewall && /etc/init.d/firewall reload
> ```

策略组方面，除了手动 `选择节点` 之外，强烈建议建一个自动测速组（如 `🇺🇸 美国自动`，`type: url-test`，`interval: 180`），用 `exclude-filter` 过滤掉订阅里混进来的提示项/落地/明文节点（`exclude-type: "http|socks5"`），再把 APNs 和 FCM 的 21 条推送规则插在 `rules` 最前面指向自动测速组，平时手动切节点时手机消息推送不会跟着断。配好后在 F50 的 Zashboard（`:7788/ui/`）里可以看到各地区自动测速组、内核内存占用（约 60 MiB）以及全部 `rule-providers` 的条目与同步时间：

![中兴 F50 Zashboard 代理策略组面板：规则模式下直观管理手动选组与各地区 URLTest 自动测速组，核心内存占用仅约 60 MiB](../images/cudy-tr3000-immortalwrt-guide/f50-zashboard-proxies.webp)

![中兴 F50 Zashboard 规则提供商页：核对各 HTTP 规则集的条目数与最后更新时间，确保规则集已正常加载非零](../images/cudy-tr3000-immortalwrt-guide/f50-zashboard-providers.webp)

> [!note] 避开 F50 默认模板里的三个小陷阱
> 1. **拼写与默认广告规则**：不少网上流传的 Clash 模板把 `prefer-h3` 拼成了 `perfer-h3`，而且 `拦截广告` 组默认选的是 `PASS`（放行）不是 `REJECT`，导入后记得核对。
> 2. **顶部自带 `UDP/443 REJECT`**：很多现成模板会在 `rules` 最前面写一条 `AND,((NETWORK,UDP),(DST-PORT,443)),REJECT` 把 QUIC/HTTP3 一刀切全杀掉；如果你节点支持 UDP 且想正常跑 HTTP/3，记得把这条删掉或收窄。
> 3. **不要把 F50 里的 `DIRECT` 当成“回校园网”**：流量只要进了 F50，F50 规则里的 `DIRECT` 走的是**F50 自己的 5G 蜂窝卡直连**，而不是绕回 Cudy 的校园网！这也是为什么前面一定要在 Cudy 上做选择性分流，而不是把全网流量全扔给 F50。

#### 3. 副路由和本机代理共存的三个暗坑

- **F50 蜂窝回包被自己 `mangle/CLASH` 吞掉**：这是在 Android 随身 Wi-Fi 上折腾透明代理最经典的问题。`LOCAL_IP_V4` 子链里的 `RETURN` 返回到父链 `CLASH` 后还会继续往下撞到 `TPROXY`，等于把蜂窝口回来的包又劫持了一遍，整台 F50 直接断网。必须在 `CLASH` 链第一条插一条放行蜂窝入站的规则，并写进 `/data/clash/Scripts/Clash.Service` 启动钩子里：

```bash file="fix-f50-cellular-return.sh"
iptables -t mangle -I CLASH 1 -i sipa_eth+ -j RETURN
```

- **带 Cloudflare ECH 的站点（如 Linux.do）写了 `DIRECT` 照样走代理**：如果域名解析走的是普通外部 DoH，F50 压根没见过原始域名，流量过来时 Mihomo sniffer 嗅探到 ECH 外层的 `cloudflare-ech.com` 就会覆盖目标地址落进 `MATCH`。把对应域名条件转发给 F50 解析真实 IP，并在 `sniffer.skip-domain` 里加上 `+.cloudflare-ech.com` 即可。另外重启 F50 时，如果插件自带的启动生成器强行把 `fakeip-filter` 改写回旧格式导致 `rule` 模式启动报错，记得在 `Clash.Service start` 前先规范化配置，启动成功后再发 `SIGHUP` 重载。
- **电脑开了本机代理（Proxifier）打架**：电脑连着 Fake-IP 路由器时，本机代理核心拿不到 F50 里的 Fake-IP 映射表。把 Proxifier 的**「通过代理解析域名」打开（`TryLocalDnsFirst=false`）**，让应用直接把域名交给本机代理核心就互不干扰啦。

### Tailscale 远程连回宿舍

25.12 固件里可以直接跑精简版 Tailscale 1.106.5（原生 nftables）。通过 `tailscale up --advertise-routes=192.168.6.0/24 --advertise-exit-node --accept-dns=false` 就能在外面连回宿舍局域网（别开 `--accept-dns=true`，免得它覆写系统的 DNS 链，MagicDNS 交给 AdGuardHome 按后缀转给 `100.100.100.100` 就好）。

另外有两点跟 **UDP 直连**密切相关：

- **放行 WAN 入站 IPv6 UDP `41641`**：前面关闭 `mwan3` 的 `sticky` 后，局域网里的电脑发出的 IPv4 UDP STUN 会被拆到三条校园线，外网直连内网机器很容易退回 DERP 中继；但路由器本机拿到了公网 `/128` IPv6，只要在防火墙给 `wan` 区域放行一条 **IPv6 UDP `41641` 入站规则**，外网手机/电脑就能以 7–11 ms 低延迟直连路由器再经子网路由访问宿舍内网：

```bash file="allow-tailscale-ipv6-udp.sh"
uci set firewall.allow_tailscale_ipv6=rule
uci set firewall.allow_tailscale_ipv6.name='Allow-Tailscale-IPv6-Direct'
uci set firewall.allow_tailscale_ipv6.src='wan'
uci set firewall.allow_tailscale_ipv6.family='ipv6'
uci set firewall.allow_tailscale_ipv6.proto='udp'
uci set firewall.allow_tailscale_ipv6.dest_port='41641'
uci set firewall.allow_tailscale_ipv6.target='ACCEPT'
uci commit firewall && /etc/init.d/firewall reload
```

> [!example]- 展开查看：Tailscale 防火墙区域、LAN SNAT（防 Windows 防火墙拦截）与 Exit Node DNS 劫持
> 很多同学跑完 `tailscale up` 后发现能 ping 通路由器，却死活连不上宿舍里的 Windows 台式机或 NAS
>
> 1. **防火墙区域与转发**（让 `tailscale0` 跟 `lan`、`wan` 互通，同时把 Exit Node 的 IPv4 DNS 劫持回路由器 AdGuardHome）：
>
> ```bash file="setup-tailscale-firewall.sh"
> uci set network.tailscale=interface
> uci set network.tailscale.proto='none'
> uci set network.tailscale.device='tailscale0'
> 
> uci set firewall.tszone=zone
> uci set firewall.tszone.name='tailscale'
> uci set firewall.tszone.input='ACCEPT'
> uci set firewall.tszone.output='ACCEPT'
> uci set firewall.tszone.forward='ACCEPT'
> uci set firewall.tszone.masq='1'
> uci add_list firewall.tszone.network='tailscale'
> 
> uci set firewall.ts_ac_lan=forwarding
> uci set firewall.ts_ac_lan.src='tailscale'
> uci set firewall.ts_ac_lan.dest='lan'
> uci set firewall.ts_ac_wan=forwarding
> uci set firewall.ts_ac_wan.src='tailscale'
> uci set firewall.ts_ac_wan.dest='wan'
> uci set firewall.lan_ac_ts=forwarding
> uci set firewall.lan_ac_ts.src='lan'
> uci set firewall.lan_ac_ts.dest='tailscale'
> 
> uci set firewall.force_tailscale_dns=redirect
> uci set firewall.force_tailscale_dns.name='Force-Tailscale-DNS-to-router'
> uci set firewall.force_tailscale_dns.src='tailscale'
> uci set firewall.force_tailscale_dns.dest='lan'
> uci set firewall.force_tailscale_dns.proto='tcp udp'
> uci set firewall.force_tailscale_dns.src_dport='53'
> uci set firewall.force_tailscale_dns.dest_ip='192.168.6.1'
> uci set firewall.force_tailscale_dns.dest_port='53'
> uci set firewall.force_tailscale_dns.target='DNAT'
> 
> uci commit network && uci commit firewall
> /etc/init.d/network reload && /etc/init.d/firewall reload
> ```
>
> 2. **把来自 `100.64.0.0/10` 访问内网的流量在 `br-lan` 上做一次 SNAT**（Windows Defender 和部分 NAS 默认拦截非本网段源 IP，做完 SNAT 后宿主机看到的来源是 `192.168.6.1`，RDP/SMB/VNC 立刻就通）：
>
> ```text file="/etc/nftables.d/40-tailscale-lan-snat.nft"
> chain tailscale_lan_snat {
>     type nat hook postrouting priority 101; policy accept;
>     ip saddr 100.64.0.0/10 ip daddr 192.168.6.0/24 oifname "br-lan" masquerade comment "SNAT Tailscale subnet clients to LAN"
> }
> ```
>
> 3. **顺手把 Exit Node 发来的 IPv6 DNS 53 也 DNAT 到路由器本机 Tailscale IPv6**（把 `<路由器Tailscale_IPv6>` 换成 `tailscale ip -6` 看到的 `fd7a:...` 地址）：
>
> ```text file="/etc/nftables.d/63-ts-v6-dns.nft"
> chain cudy_ts_v6_dns {
>     type nat hook prerouting priority dstnat; policy accept;
>     iifname "tailscale0" meta nfproto ipv6 meta l4proto { tcp, udp } th dport 53 counter dnat ip6 to <路由器Tailscale_IPv6> comment "Force-Tailscale-v6-DNS-to-router"
> }
> ```

有两个小细节建议在 Cudy TR3000 里一起配置：

1. **给 Go 进程设内存上限**：512 MB 内存的机器跑 `tailscaled` 和 `AdGuardHome`，大流量突发很容易把 `zram` 撑卡顿。编辑 `/etc/init.d/adguardhome` 和 `/etc/init.d/tailscale`，在 `procd_open_instance` 块里各加一行 **`procd_set_param env GOMEMLIMIT=128MiB GOGC=50`** 然后重启服务，稳很多。
2. **开 Exit Node 时微信发图卡 4 秒**：哪怕 DNS 过滤了 `AAAA`，微信这类 App 还是会直接连裸 IPv6 地址。以前路由表没给 tailnet 来源配 IPv6 出口，内核查路由直接回 `ICMPv6 unreachable`，客户端傻等 4 秒超时才回退 IPv4，有时甚至不回退。加一条只针对 `tailscale0` 来源 `fd7a:115c:a1e0::/48` 的独立路由表 `458`（`local default dev lo`）配合 nft `input` 链对公网 IPv6 直接回 `reject with tcp reset`，客户端超时从 **`4.002s`** 降到 **`5–8 ms`** 秒切 IPv4，还不影响路由器本机 `wan6` 公网 IPv6 直连 Tailscale。

> [!example]- 展开查看：Tailscale Exit Node 公网 IPv6 秒拒完整配置（直接复制可用）
> 第一步，新建 `/etc/nftables.d/64-ts-v6-fast-reject.nft`（把 `fd12:3456:789a::/48` 换成你自己路由器的 ULA 前缀），然后跑 `fw4 check && /etc/init.d/firewall reload`：
>
> ```text file="/etc/nftables.d/64-ts-v6-fast-reject.nft"
> chain cudy_ts_v6_fast_reject {
>     type filter hook input priority filter - 5; policy accept;
>     iifname "tailscale0" meta nfproto ipv6 ip6 saddr fd7a:115c:a1e0::/48 ip6 daddr != { ::1, fd7a:115c:a1e0::/48, fd12:3456:789a::/48, fe80::/10, ff00::/8 } meta l4proto tcp counter reject with tcp reset
>     iifname "tailscale0" meta nfproto ipv6 ip6 saddr fd7a:115c:a1e0::/48 ip6 daddr != { ::1, fd7a:115c:a1e0::/48, fd12:3456:789a::/48, fe80::/10, ff00::/8 } counter reject with icmpx admin-prohibited
> }
> ```
>
> 第二步，新建 `/etc/init.d/ts-v6-fast-reject`，赋予执行权限并设开机自启（`chmod +x /etc/init.d/ts-v6-fast-reject && /etc/init.d/ts-v6-fast-reject enable && /etc/init.d/ts-v6-fast-reject start`）：
>
> ```bash file="/etc/init.d/ts-v6-fast-reject"
> #!/bin/sh /etc/rc.common
> START=95
> STOP=10
>
> start() {
> 	nft list chain inet fw4 cudy_ts_v6_fast_reject >/dev/null 2>&1 || return 1
> 	ip -6 route replace local default dev lo table 458
> 	ip -6 rule show pref 32767 | grep -Fq "from fd7a:115c:a1e0::/48 lookup 458" || \
> 		ip -6 rule add from fd7a:115c:a1e0::/48 lookup 458 pref 32767
> }
>
> stop() {
> 	ip -6 rule del from fd7a:115c:a1e0::/48 lookup 458 pref 32767 2>/dev/null || true
> 	ip -6 route flush table 458 2>/dev/null || true
> }
> ```

---

## 第七步：Cudy TR3000 专坑避雷与 25.12 性能调优

下面这几个坑都是这台机器长期挂机撞出来的，网上不太容易搜全，遇到对应症状直接对号入座就行。

### 坑 1：2.5G WAN 口（RTL8221B）开机偶发 `-110` 掉驱动

某天……

早上路由器启动，校园网三条线全灰，查 `eth0` 发现压根没 `UP`（`flags=0x1002`）、`/sys/bus/mdio_bus/devices/mdio-bus:01/driver` 直接为空，更惨的是 `mwan3` 默默切到 F50 蜂窝兜底，台式机趁机走 5G 流量更新 Steam 游戏一口气干掉 **91.45 GB**😭。

看 `dmesg` 抓到的罪魁祸首是外置 2.5G PHY 对接千兆上联时的开机 SerDes 初始化超时：

```bash file="dmesg-rtl8221b.log"
RTL8221B-VB-CG 2.5Gbps PHY (C45) mdio-bus:01: rtl822xb_config_init failed: -110 # [!code highlight]
SerDes setup timed out, retrying
```

内核只硬件复位重试一次，两次都撞 `-110` 就直接解绑驱动躺平。**所以千万别在驱动解绑后直接运行 `ip link set eth0 up`**（那样会降级绑成 `Generic Clause 45 PHY` 导致 2.5G 口残废），也**别用 `ifup`**（会先 `down` 把刚救活的口又关掉）。正确救法是先把 `mdio-bus:01` 写回 `/sys/bus/mdio_bus/drivers/RTL8221B-VB-CG 2.5Gbps PHY (C45)/bind`，循环拉起到 `carrier=1`，再用 `ubus call network.interface.wan up` 无损唤醒。

### 坑 2：USB 3.0 控制器开机死锁（`xhci-mtk HC died`）

如果 USB 口插着中兴 F50 这类设备，开机阶段 F50 在 USB 3.0 SuperSpeed 下反复闪断几次就会把 MT7981 的 xHCI 控制器打进 `HC died`（寄存器 `USBSTS` 里 `HCH=1`），之后怎么拔插 USB 线都没反应。

解决办法是写个开机脚本放在 **`START=01`**（比 `S10boot` 和 `S20network` 都早，抢在第一次 SuperSpeed 枚举之前）把 USB 3.0 根口关掉，强制走稳定的 USB 2.0（480 Mbps 对蜂窝副线绰绰有余），笔者的流量卡是 QCI 9，人下人限速规则，因此不必担心跑不满：

```bash file="/etc/init.d/f50-usb2"
#!/bin/sh /etc/rc.common
START=01 # [!code highlight]

PORT=/sys/bus/usb/devices/usb2/2-0:1.0/usb2-port1

start() {
    if [ -w "$PORT/disable" ]; then
        printf 1 > "$PORT/disable" 2>/dev/null
    fi
}
```

写完记得赋权并设为开机自启（很多人建完 `/etc/init.d/` 脚本忘了这步导致重启不生效）：

```bash
chmod +x /etc/init.d/f50-usb2
/etc/init.d/f50-usb2 enable && /etc/init.d/f50-usb2 start
```

万一已经挂死，可以读 `/sys/kernel/debug/usb/xhci/11200000.usb/reg-op` 确认 `HCH=1`，然后对 `/sys/bus/platform/drivers/xhci-mtk/{unbind,bind}` 写入 `11200000.usb` 重置控制器，**重绑返回后第一时间把 `usb2-port1/disable` 重新写回 `1`**。

### 坑 3：LuCI 强制 HTTPS 崩溃 + OpenSSL 引擎拖慢本机 `curl`

如果开了 LuCI 强制 HTTPS 后一点概览页就转圈、日志里 `uhttpd` 报 `SIGSEGV`，检查 `libustream-openssl` 是否是 2024 旧版（有著名的释放后使用 Bug，升到新版即可）。同时顺手检查一下 OpenSSL 引擎设置：UCI 里如果开着 `openssl.afalg` 和 `openssl.devcrypto`，除了在日志刷 `cipher_init` 警告，还会把路由器上**每次 `curl` 启动拖慢到 `1.11s`**。关掉它们后 `curl` 立刻掉回 **`10–20 ms`**：

```bash
uci set openssl.afalg.enabled='0'
uci set openssl.devcrypto.enabled='0'
uci commit openssl && /etc/init.d/openssl start && /etc/init.d/uhttpd restart
```

### 坑 4：Bandix 关了持久化还在写闪存

装了 `luci-app-bandix` 监控流量的话，哪怕在配置里把 `traffic_enable_storage` 设为 `0`，它仍会往 `/usr/share/bandix/metrics/longterm/` 周期写文件。如果没配自定义限速策略，建议直接把 `bandix.general.data_dir` 迁到内存盘 `/tmp/bandix`。

### 25.12 绑核调优，以及为什么我没开硬件加速

升完 25.12 跑压测时发现两件事：

1. 默认情况下有线 `15100000.ethernet`、无线 `mt7915e` 和 USB `xhci-hcd:usb1` 的硬中断全挤在 CPU0，而 `packet_steering=1` 又把 `eth0` 软中断全推给了跟无线同核的 CPU1，跑满下载时两颗核忙闲差了 20 个百分点。
2. 25.12 自带的 `50-adguardhome.conf` 把 UDP 缓冲区上限抬到了 `7.5 MB`（`quic-go`[^2] 要求的下限），如果自己写过 `98-network-tuning.conf` 记得别不小心把它盖回 2 MB。

写个简单的开机绑核脚本把 `ethernet` 绑 CPU0、`mt7915e` 和 `xhci` 绑 CPU1，配合 `packet_steering='2'`、开 RFS（`steering_flows='128'`、`net.core.rps_sock_flow_entries=4096`），并保持 `rmem_max`/`wmem_max=7500000`：

```bash file="/etc/init.d/cudy-irq-affinity"
#!/bin/sh /etc/rc.common
START=26
STOP=90

set_irq_by_name() {
	local pattern="$1" mask="$2" irqs irq
	irqs="$(awk -v pat="$pattern" '$0 ~ pat { sub(/:$/, "", $1); if ($1 ~ /^[0-9]+$/) print $1 }' /proc/interrupts)"
	for irq in $irqs; do
		[ -w "/proc/irq/$irq/smp_affinity" ] && printf '%s\n' "$mask" > "/proc/irq/$irq/smp_affinity" 2>/dev/null
	done
}

start() {
	[ -d /sys/devices/system/cpu/cpu1 ] || return 0
	set_irq_by_name '15100000\.ethernet$' 1 # CPU0：有线口 # [!code highlight]
	set_irq_by_name 'mt7915e$' 2            # CPU1：无线 # [!code highlight]
	set_irq_by_name 'xhci-hcd:usb1$' 2      # CPU1：USB 与有线错开
}
```

配套把内核参数写入 `/etc/sysctl.d/98-network-tuning.conf`，并打开跨核包引导和自启绑核服务：

```ini file="/etc/sysctl.d/98-network-tuning.conf"
net.ipv4.tcp_slow_start_after_idle = 0
net.ipv4.tcp_fastopen = 3
net.ipv4.tcp_mtu_probing = 1
net.core.netdev_max_backlog = 2048
net.core.netdev_budget = 600
net.core.rmem_max = 7500000
net.core.wmem_max = 7500000
net.ipv4.tcp_rmem = 4096 131072 4194304
net.ipv4.tcp_wmem = 4096 16384 4194304
net.core.rps_sock_flow_entries = 4096
```

```bash file="enable-tuning.sh"
chmod +x /etc/init.d/cudy-irq-affinity
/etc/init.d/cudy-irq-affinity enable && /etc/init.d/cudy-irq-affinity start
sysctl -p /etc/sysctl.d/98-network-tuning.conf
uci set network.globals.packet_steering='2'
uci set network.globals.steering_flows='128'
uci commit network
```

同一台 5 GHz 设备跑 4 路并发 8 MiB HTTPS 下载，调前调后对比很直观：

| 轮次 | 吞吐 (Mbps) | CPU0 忙度 | CPU1 忙度 | 跨核 `IPI1` | `eth0` RX 中断 |
| :--- | :---: | :---: | :---: | :---: | :---: |
| 调优前 · R1 | 101.9 | 19.1% | 39.1% | 9,428 | 5,201 |
| 调优前 · R2 | 88.9 | 28.8% | 42.2% | 10,029 | 6,381 |
| **调优后 · R1** | **98.7** | **42.4%** | **33.7%** | **5,629** | **3,573** |
| **调优后 · R2** | **96.7** | **32.4%** | **30.8%** | **5,210** | **4,516** |

跨核 `IPI1` 少了约 44.3%，双核负载基本拉平到 `32.4% / 30.8%`。

至于防火墙里的**软件/硬件 Flow Offload**，我在实机上专门测过 MT7981 的硬件 PPE 卸载，最后主动关掉了：单流下同一份 `8,388,608 B`（8 MiB）文件命中 PPE 后，因为绕过了内核协议栈，Bandix eBPF 统计只记到 **`2,027,458 B`**（连四分之一都不到），`conntrack` 回包更是只记到 `35,009 B`；关掉恢复软转发就回到正常的 `8,733,252 B`。宿舍两三百兆带宽双核软转发才占 30% 出头，没必要为了省这点 CPU 把流量统计和策略分流搞残，只留 `mt76` WED[^3] 和转发 UDP GRO 就够用（在 **网络 → 防火墙** 里保持「流量卸载类型」为 `无`，下面顺便也能一眼核对各区域转发和 `wan` 动态伪装状态）：

> [!example]- 展开查看：为有线口开启转发 UDP GRO（提升 Tailscale / WireGuard 吞吐，不碰 F50 的 `eth2`）
> 保存为 `/etc/hotplug.d/iface/96-wan-udp-gro` 并 `chmod +x`（需已安装 `ethtool`，同时加进 `/etc/sysupgrade.conf`）：
>
> ```bash file="/etc/hotplug.d/iface/96-wan-udp-gro"
> #!/bin/sh
> case "$ACTION:$INTERFACE" in
> 	ifup:wan|ifupdate:wan)
> 		ethtool -K eth0 rx-udp-gro-forwarding on rx-gro-list off || {
> 			logger -t wan-udp-gro "Failed to enable UDP forwarding GRO on eth0"
> 			exit 1
> 		}
> 		;;
> 	ifup:lan|ifupdate:lan)
> 		ethtool -K eth1 rx-udp-gro-forwarding on rx-gro-list off || {
> 			logger -t wan-udp-gro "Failed to enable UDP forwarding GRO on eth1"
> 			exit 1
> 		}
> 		;;
> esac
> ```

![LuCI 网络 -> 防火墙常规设置与区域表：流量卸载类型保持「无」，lan / guest 分别转发至 wan，wan 区域开启 IP 动态伪装](../images/cudy-tr3000-immortalwrt-guide/luci-firewall-zones.webp)

全部调完之后，日常登录 LuCI 首页基本一眼就能把整台机器的状态看全——系统温度稳在 45°C 上下（双频 Wi-Fi 芯片 35°C）、`/overlay` 剩余 45 MB、三拨均衡 33/34/33%、F50 稳在 480M USB2、分流护栏与近 5 分钟外网实时流量曲线都在一张页面里：

![ImmortalWrt 25.12 定制 Aurora 概览控制台与 Bandix 近 5 分钟实时流量图：散热底座下系统温度约 45°C、无线 35°C，三拨占比与各项核心服务状态一目了然](../images/cudy-tr3000-immortalwrt-guide/luci-overview.webp)

> [!tip]- 两个提升体验的小设置（展开查看）
>
> - **现代终端 SSH 连 OpenWrt 报 `unknown terminal type`**：用 Ghostty / Kitty / WezTerm 直连 OpenWrt 经常退格键乱码，把下面这段存成 `/etc/profile.d/99-term-fallback.sh` 即可自动降级成 `xterm-256color`：
>
> ```bash file="/etc/profile.d/99-term-fallback.sh"
> _has_ti() {
> 	[ -n "$1" ] || return 1
> 	_d="${1%"${1#?}"}"
> 	[ -f "/etc/terminfo/$_d/$1" ] || [ -f "/usr/share/terminfo/$_d/$1" ]
> }
> if [ -n "${TERM:-}" ] && ! _has_ti "$TERM"; then
> 	for _t in xterm-256color xterm vt100 dumb; do
> 		_has_ti "$_t" && export TERM="$_t" && break
> 	done
> 	unset _t
> fi
> unset _d; unset -f _has_ti
> ```
>
> - **自己改过的脚本记得写进 `/etc/sysupgrade.conf`**：往 `/etc/nftables.d/`、`/etc/init.d/` 或 `/usr/sbin/` 新加文件后，顺手把路径加进 `/etc/sysupgrade.conf`，再用 `sysupgrade -l` 核对一眼，下次升固件就不会白干。注意包含 Wi-Fi 密码、校园账号、代理订阅和 Tailscale 身份的完整备份要存在自己电脑上而不是无脑上传 GitHub。

---

## 最后：一套通用(?)的排错自检命令

路由器抽风时先别急着拔电源重启，SSH 连上去按下面从底层到上层扫一遍，基本一分钟就能定位卡在哪一层，知其然而知其所以然，才能更好地修复网络问题：

```bash file="openwrt-check.sh"
# 1. 看硬件板型、剩余闪存和未提交的 UCI 改动
ubus call system board
df -h /overlay
uci changes

# 2. 看各接口状态、IPv4/IPv6 路由和策略规则
ubus call network.interface dump | head -n 60
ip -4 route show table main
ip -6 addr show dev eth0
ip -4 rule show

# 3. 分别测校园网口、DNS 和 IPv6 连通性
curl --interface eth0 -I --max-time 8 https://www.baidu.com
nslookup www.baidu.com 127.0.0.1
ping -6 -c 2 2001:da8::666

# 4. 看最近日志和现役防火墙规则
logread -l 60
nft list tables
```

实际上现在 AI 足够聪明，可以将路由器 SSH 抛给本地的 Agent，它会处理妥当的。

> [!example]- 展开查看：想自己拉仓库在 Linux 下编译同款 25.12 固件？
> macOS 默认 APFS 不区分大小写，不能直接编 OpenWrt。在 Linux 机器上拉下仓库后，准备两个还不存在的空目录跑下面三条即可（`versions.lock` 锁死了 6 个上游仓库 commit，编完会自动用 `verify.py` 解包校验分区、DTB、NMBM 和容量红线，且已禁掉容易编炸的 Ruby YJIT）：
>
> ```bash file="build-25.12.sh"
> git clone https://github.com/majianyu2007/immortalwrt-mt7981-cudy-tr3000.git
> cd immortalwrt-mt7981-cudy-tr3000
>
> python3 -B firmware/test_verify.py
> bash firmware/test-uci.sh "$PWD/uci-work"
> bash firmware/build.sh "$PWD/build-2512"
> ```

整套配置和补丁我都会跟着宿舍这台机器继续维护，后面如果换了新玩法或者又撞出什么离谱雷霆坑，我会继续更新。

To Be Continued……

[^1]: **NMBM (NAND Media Block Management)**：联发科平台用于 SPI-NAND 闪存的坏块映射层，在闪存尾部预留替换块池，避免 UBI 直接撞到坏块导致无法启动。
[^2]: **`quic-go` 缓冲区要求**：AdGuardHome 与 Tailscale 底层都用到了 `quic-go`，官方建议内核 `net.core.rmem_max` 和 `net.core.wmem_max` 至少设为 `7500000` 字节，否则启动会报缓冲区不足警告。
[^3]: **WED (Wireless Ethernet Dispatch)**：MT798x 平台在 `mt76` 驱动里支持的无线硬件直通机制，可与关闭 `fw4` flow offload 的常规软转发共存。
