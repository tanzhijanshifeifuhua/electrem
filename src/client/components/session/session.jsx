/**
 * terminal/sftp wrapper
 */
import { createRef } from 'react'
import { Component } from 'manate/react/class-components'
import Term from '../terminal/terminal.jsx'
import Sftp from '../sftp/sftp-entry'
import RdpSession from '../rdp/rdp-session'
import VncSession from '../vnc/vnc-session'
import WebSession from '../web/web-session.jsx'
import {
  SearchOutlined,
  FullscreenOutlined,
  PaperClipOutlined,
  CloseOutlined,
  ApartmentOutlined
} from '@ant-design/icons'
import {
  Tooltip,
  message,
  Splitter
} from 'antd'
import { pick } from 'lodash-es'
import copy from 'json-deep-copy'
import classnames from 'classnames'
import {
  paneMap,
  connectionMap,
  terminalRdpType,
  terminalVncType,
  terminalWebType,
  terminalTelnetType,
  terminalFtpType
} from '../../common/constants'
import { SplitViewIcon } from '../icons/split-view'
import { refs } from '../common/ref'
import safeName from '../../common/safe-name'
import './session.styl'

const e = window.translate
const SplitterPane = Splitter.Panel

export default class SessionWrapper extends Component {
  constructor (props) {
    super(props)
    this.domRef = createRef()
    this.state = {
      cwd: '',
      sftpPathFollowSsh: !!props.config.sftpPathFollowSsh,
      key: Math.random(),
      splitSize: [50, 50],
      sessionOptions: null,
      delKeyPressed: false,
      broadcastInput: false
    }
    props.tab.sshSftpSplitView = !!props.config.sshSftpSplitView
  }

  minWithForSplit = 640
  minHeightForSplit = 400

  componentWillUnmount () {
    clearTimeout(this.backspaceKeyPressedTimer)
  }

  getDom = () => {
    return this.domRef.current
  }

  isDisabled = () => {
    const { enableSsh, enableSftp, enableScp } = this.props.tab
    // 如果 SSH 被禁用，或者 SFTP 和 SCP 都被禁用，则禁用文件管理器
    return enableSsh === false || (enableSftp === false && enableScp !== true)
  }

  isSshDisabled = () => {
    return this.props.tab.enableSsh === false
  }

  isSftpDisabled = () => {
    const { enableSftp, enableScp } = this.props.tab
    // 如果 SFTP 和 SCP 都被禁用，则禁用文件管理器
    return enableSftp === false && enableScp !== true
  }

  handleSshSftpSplitView = () => {
    const nv = !this.props.tab.sshSftpSplitView
    this.editTab({
      sshSftpSplitView: nv
    })
    window.store.triggerResize()
  }

  canSplitView = () => {
    const {
      width,
      height
    } = this.props
    if (this.isDisabled()) {
      return false
    }
    return width > this.minWithForSplit ||
      height > this.minHeightForSplit
  }

  getSplitDirection = () => {
    const {
      sshSftpSplitView
    } = this.props.tab
    if (!sshSftpSplitView || !this.canSplitView()) {
      return 'tabed'
    }
    const {
      width,
      height
    } = this.props
    const ratio = width / height
    const baseRatio = this.minWithForSplit / this.minHeightForSplit
    const wider = ratio > baseRatio
    return wider ? 'leftRight' : 'topDown'
  }

  handleClick = () => {
    window.store.activeTabId = this.props.tab.id
  }

  onDrop = (e) => {
    e.preventDefault()
    const { target } = e
    if (!target) {
      return
    }
    let fromTab
    try {
      fromTab = JSON.parse(e.dataTransfer.getData('fromFile'))
    } catch (e) {
      return
    }
    const onDropElem = this.getDom()
    const { batch } = this.props.tab
    if (!onDropElem || !fromTab || fromTab.batch === batch) {
      return
    }
    const { store } = window
    const { tabs } = store
    const t = tabs.find(t => t.id === fromTab.id)
    if (!t) {
      return
    }
    // Handle currentTab change if needed
    const fromBatch = fromTab.batch
    if (window.store[`activeTabId${fromBatch}`] === fromTab.id && fromBatch !== batch) {
      // Find next tab in the same batch
      const nextTab = tabs.find((t, i) =>
        t.id !== fromTab.id && t.batch === fromBatch
      )
      window.store[`activeTabId${fromBatch}`] = nextTab ? nextTab.id : ''
    }
    t.batch = batch
    this.clearCls()
  }

  clearCls = () => {
    this.getDom()?.classList.remove('drag-over')
  }

  addCls = () => {
    this.getDom()?.classList.add('drag-over')
  }

  onDragEnter = () => {
    this.addCls()
  }

  onDragLeave = (e) => {
    this.clearCls()
  }

  onDragEnd = (e) => {
    this.clearCls()
    e && e.dataTransfer && e.dataTransfer.clearData()
  }

  onDelKeyPressed = () => {
    this.setState({
      delKeyPressed: true
    })
    this.backspaceKeyPressedTimer = setTimeout(() => {
      this.setState({
        delKeyPressed: false
      })
    }, 5000)
  }

  handleChangeDelMode = (backspaceMode) => {
    this.setState({
      backspaceMode
    })
  }

  handleDismissDelKeyTip = () => {
    window.store.dismissDelKeyTip()
  }

  setCwd = (cwd) => {
    this.setState({
      cwd
    })
  }

  toggleCheckSftpPathFollowSsh = () => {
    const nv = !this.state.sftpPathFollowSsh
    if (nv) {
      // 根据当前使用的协议显示不同的提示
      const isUsingScp = this.props.tab.enableScp === true
      const tipKey = isUsingScp ? 'sftpPathFollowSshTip' : 'sftpPathFollowSshTip'
      const tipText = e(tipKey).replace('SFTP', isUsingScp ? 'SCP' : 'SFTP')
      message.warning(tipText, 8)
    }
    this.setState({
      sftpPathFollowSsh: nv
    })
  }

  editTab = (up) => {
    const {
      tab,
      editTab
    } = this.props
    editTab(
      tab.id,
      up
    )
  }

  onChangePane = pane => {
    const update = {
      pane
    }
    if (pane === paneMap.fileManager) {
      this.setState({
        enableSftp: true
      })
    }
    this.editTab(update)
  }

  computePosition = (index) => {
    return {
      left: 0,
      top: 0
    }
  }

  getWidth = () => {
    return this.props.width
  }

  renderTerminals = () => {
    const {
      sessionOptions,
      sftpPathFollowSsh,
      broadcastInput
    } = this.state
    const {
      tab
    } = this.props
    const {
      pane, type, sshSftpSplitView
    } = tab
    if (type === terminalWebType) {
      const webProps = {
        tab,
        width: this.props.width,
        height: this.props.height,
        reloadTab: this.props.reloadTab
      }
      return (
        <WebSession
          {...webProps}
        />
      )
    }
    if (type === terminalRdpType || type === terminalVncType) {
      const rdpProps = {
        tab: this.props.tab,
        ...pick(this.props, [
          'resolutions',
          'height',
          'width',
          'tabsHeight',
          'leftSidebarWidth',
          'pinned',
          'openedSideBar',
          'delTab',
          'config',
          'reloadTab',
          'editTab'
        ]),
        ...pick(
          this,
          [
            'fullscreenIcon'
          ])
      }
      if (type === terminalVncType) {
        return (
          <VncSession
            {...rdpProps}
          />
        )
      }

      return (
        <RdpSession
          {...rdpProps}
        />
      )
    }

    if (type === terminalFtpType) {
      const ftpProps = {
        ...this.props,
        ...pick(this, [
          'onChangePane',
          'setCwd'
        ]),
        isFtp: true
      }
      return (
        <Sftp
          {...ftpProps}
        />
      )
    }

    const cls = pane === paneMap.terminal ||
      (sshSftpSplitView && this.canSplitView())
      ? 'terms-box'
      : 'terms-box hide'
    const {
      width,
      height
    } = this.calcTermWidthHeight()
    const themeConfig = copy(window.store.getThemeConfig())
    const logName = safeName(`${tab.title ? tab.title + '_' : ''}${tab.host ? tab.host + '_' : ''}${tab.id}`)
    const pops = {
      ...this.props,
      sftpPathFollowSsh,
      themeConfig,
      broadcastInput,
      pane,
      ...pick(
        this,
        [
          'onChangePane',
          'setCwd',
          'onDelKeyPressed'
        ]),
      ...this.computePosition(),
      width,
      height
    }
    return (
      <div
        className={cls}
        style={{
          width,
          height
        }}
      >
        <Term
          logName={logName}
          sessionOptions={sessionOptions}
          {...pops}
        />
      </div>
    )
  }

  isNotTerminalType = () => {
    const { type } = this.props.tab
    return type === terminalRdpType ||
      type === terminalVncType ||
      type === terminalWebType ||
      type === terminalTelnetType ||
      type === terminalFtpType
  }

  calcSftpWidthHeight = () => {
    const {
      width,
      height
    } = this.props
    if (!this.canSplitView() || !this.props.tab.sshSftpSplitView) {
      return {
        width,
        height
      }
    }
    const direction = this.getSplitDirection()
    const [, size2] = this.state.splitSize
    const w = direction === 'leftRight' ? size2 * width / 100 : width
    const h = direction === 'leftRight' ? height : size2 * height / 100
    return {
      width: w,
      height: h
    }
  }

  calcTermWidthHeight = () => {
    const width = this.getWidth()
    const height = this.props.computeHeight(
      this.props.height
    )
    if (!this.canSplitView() || !this.props.tab.sshSftpSplitView) {
      return {
        width,
        height
      }
    }
    const direction = this.getSplitDirection()
    const [size1] = this.state.splitSize
    const w = direction === 'leftRight' ? size1 * width / 100 : width
    const h = direction === 'leftRight' ? height : size1 * height / 100
    return {
      width: w,
      height: h
    }
  }

  renderSftp = () => {
    const {
      sessionOptions,
      enableSftp,
      sftpPathFollowSsh,
      cwd
    } = this.state
    const { pane, id, sshSftpSplitView } = this.props.tab
    if (
      this.isNotTerminalType() ||
      this.isSftpDisabled()
    ) {
      return null
    }
    const height = this.props.computeHeight(
      this.props.height
    )
    const cls = pane === paneMap.fileManager ||
    (sshSftpSplitView && this.canSplitView())
      ? ''
      : 'hide'
    const exts = {
      ...this.props,
      sftpPathFollowSsh,
      sshSftpSplitView,
      cwd,
      pid: id,
      enableSftp,
      sessionOptions,
      height,
      pane,
      ...this.calcSftpWidthHeight()
    }
    return (
      <div className={cls}>
        <Sftp
          {...exts}
        />
      </div>
    )
  }

  handleFullscreen = () => {
    // Make this tab the active tab before fullscreening
    window.store.activeTabId = this.props.tab.id
    window.store.toggleTermFullscreen(true, this.props.tab.id)
  }

  toggleBroadcastInput = () => {
    this.setState({
      broadcastInput: !this.state.broadcastInput
    })
  }

  handleOpenSearch = () => {
    refs.get('term-' + this.props.tab.id)?.toggleSearch()
  }

  renderSearchIcon = () => {
    const title = e('search')
    return (
      <Tooltip title={title} placement='bottomLeft'>
        <SearchOutlined
          className='mg1r icon-info iblock pointer spliter'
          onClick={this.handleOpenSearch}
        />
      </Tooltip>
    )
  }

  fullscreenIcon = () => {
    const title = e('fullscreen')
    return (
      <Tooltip title={title} placement='bottomLeft'>
        <FullscreenOutlined
          className='mg1r icon-info iblock pointer spliter term-fullscreen-control1'
          onClick={this.handleFullscreen}
        />
      </Tooltip>
    )
  }

  renderDelTip = (isSsh) => {
    if (!isSsh || this.props.hideDelKeyTip || !this.state.delKeyPressed) {
      return null
    }
    return (
      <div className='type-tab'>
        <span className='mg1r'>Try <b>Shift + Backspace</b>?</span>
        <CloseOutlined
          onClick={this.handleDismissDelKeyTip}
          className='pointer'
        />
      </div>
    )
  }

  renderBroadcastIcon = () => {
    if (
      this.isSshDisabled()
    ) {
      return null
    }
    const { broadcastInput } = this.state
    const title = e('broadcastInput')
    const iconProps = {
      className: classnames('sess-icon pointer broadcast-icon', {
        active: broadcastInput
      }),
      onClick: this.toggleBroadcastInput
    }

    return (
      <Tooltip title={title}>
        <ApartmentOutlined {...iconProps} />
      </Tooltip>
    )
  }

  renderTermControls = () => {
    const { props } = this
    const { pane } = props.tab
    if (pane !== paneMap.terminal) {
      return null
    }
    return (
      <div className='fright term-controls'>
        {this.fullscreenIcon()}
        {this.renderSearchIcon()}
      </div>
    )
  }

  renderSplitToggle = () => {
    if (!this.canSplitView() || this.isNotTerminalType()) {
      return null
    }
    // 根据当前使用的协议显示不同的提示文本
    const { enableScp } = this.props.tab
    const isUsingScp = enableScp === true
    const protocolName = isUsingScp ? 'SCP' : 'SFTP'
    const baseTitle = e('sshSftpSplitView')
    // 将 SFTP 替换为当前使用的协议名称
    const title = baseTitle.replace('SFTP', protocolName).replace('sftp', protocolName.toLowerCase())
    
    const {
      sshSftpSplitView
    } = this.props.tab
    const cls = classnames(
      'pointer sess-icon split-view-toggle',
      {
        active: sshSftpSplitView
      }
    )
    return (
      <Tooltip title={title} placement='bottomLeft'>
        <span
          className={cls}
          onClick={this.handleSshSftpSplitView}
        >
          <SplitViewIcon />
        </span>
      </Tooltip>
    )
  }

  isSsh = () => {
    const { tab } = this.props
    return tab.authType
  }

  renderPaneControl = () => {
    const {
      sshSftpSplitView
    } = this.props.tab
    if (this.isDisabled()) {
      return null
    }
    if (sshSftpSplitView && this.canSplitView()) {
      return null
    }
    const { props } = this
    const { tab } = props
    const { pane } = tab
    const termType = tab?.type
    const isSsh = tab.authType
    const isLocal = !isSsh && (termType === connectionMap.local || !termType)
    
    // 构建标签页列表
    const controls = []
    const types = []
    
    // 添加终端标签
    controls.push(isSsh ? paneMap.ssh : paneMap.terminal)
    types.push(paneMap.terminal)
    
    // 添加文件管理器标签
    if (isSsh || isLocal) {
      // 检查初始配置：使用 _initialEnableSftp 和 _initialEnableScp 来保存初始状态
      // 如果没有初始值，则从当前值初始化
      if (tab._initialEnableSftp === undefined) {
        tab._initialEnableSftp = tab.enableSftp !== false
      }
      if (tab._initialEnableScp === undefined) {
        tab._initialEnableScp = tab.enableScp === true
      }
      
      const hasSftpConfig = tab._initialEnableSftp
      const hasScpConfig = tab._initialEnableScp
      
      // 如果两个都配置了，始终显示两个标签
      // 否则只显示配置的那个
      if (hasSftpConfig && hasScpConfig) {
        // 同时启用 SFTP 和 SCP，显示两个标签
        controls.push('sftp-tab')
        types.push(paneMap.fileManager)
        controls.push('scp-tab')
        types.push(paneMap.fileManager)
      } else if (hasScpConfig) {
        // 只启用 SCP
        controls.push('scp-tab')
        types.push(paneMap.fileManager)
      } else {
        // 只启用 SFTP 或默认
        controls.push(isSsh ? paneMap.sftp : paneMap.fileManager)
        types.push(paneMap.fileManager)
      }
    }
    
    const simpleMapper = {
      [paneMap.terminal]: 'T',
      [paneMap.fileManager]: 'F',
      [paneMap.ssh]: 'T',
      [paneMap.sftp]: 'F',
      'sftp-tab': 'F',
      'scp-tab': 'F'
    }
    
    // 获取标签显示文本
    const getLabel = (type) => {
      if (type === 'scp-tab') return 'SCP'
      if (type === 'sftp-tab') return 'SFTP'
      return e(type)
    }
    
    return (
      <div className='term-sftp-tabs fleft'>
        {
          controls.map((type, i) => {
            // 判断标签是否激活
            const isActive = () => {
              if (types[i] !== pane) return false
              if (type === 'sftp-tab') return tab.enableScp !== true
              if (type === 'scp-tab') return tab.enableScp === true
              return true
            }
            
            const cls = classnames(
              'type-tab',
              type === 'sftp-tab' ? paneMap.sftp : type === 'scp-tab' ? 'scp' : type,
              {
                active: isActive()
              }
            )
            return (
              <span
                className={cls}
                key={type + '_' + i}
                onClick={() => {
                  // 如果点击的是 SFTP 或 SCP 标签，需要切换协议
                  if (type === 'sftp-tab') {
                    this.props.editTab(tab.id, { enableScp: false })
                  } else if (type === 'scp-tab') {
                    this.props.editTab(tab.id, { enableScp: true })
                  }
                  this.onChangePane(types[i])
                }}
              >
                <span className='type-tab-txt'>
                  <span className='w500'>{getLabel(type)}</span>
                  <span className='l500'>{simpleMapper[type]}</span>
                  <span className='type-tab-line' />
                </span>
              </span>
            )
          })
        }
      </div>
    )
  }

  renderSftpPathFollowControl = () => {
    if (this.isDisabled()) {
      return null
    }
    const {
      sftpPathFollowSsh
    } = this.state
    const { props } = this
    const { tab } = props
    const { pane, enableSsh, sshSftpSplitView, enableScp } = tab
    const termType = tab?.type
    const isSsh = tab.authType
    const isLocal = !isSsh && (termType === connectionMap.local || !termType)
    
    // 根据当前使用的协议显示不同的提示文本
    const isUsingScp = enableScp === true
    const protocolName = isUsingScp ? 'SCP' : 'SFTP'
    const checkTxt = e('sftpPathFollowSsh').replace('SFTP', protocolName) + ' [Beta]'
    
    const checkProps = {
      onClick: this.toggleCheckSftpPathFollowSsh,
      className: classnames(
        'sftp-follow-ssh-icon sess-icon pointer',
        {
          active: sftpPathFollowSsh
        }
      )
    }
    const isS = pane === paneMap.terminal ||
      sshSftpSplitView
    return (
      <>
        {
          (isSsh && enableSsh) || isLocal
            ? (
              <Tooltip title={checkTxt}>
                <span {...checkProps}>
                  <PaperClipOutlined />
                </span>
              </Tooltip>
              )
            : null
        }
        {
          this.renderDelTip(isS)
        }
      </>
    )
  }

  renderControl = () => {
    if (
      this.isNotTerminalType()
    ) {
      return null
    }
    return (
      <div
        className='terminal-control fix'
      >
        {this.renderPaneControl()}
        {this.renderSftpPathFollowControl()}
        {this.renderSplitToggle()}
        {this.renderBroadcastIcon()}
        {this.renderTermControls()}
      </div>
    )
  }

  onSplitResize = (sizes) => {
    const direction = this.getSplitDirection()
    const {
      width,
      height
    } = this.props
    const all = direction === 'leftRight' ? width : height
    const size = sizes.map(d => d * 100 / all)
    this.setState({
      splitSize: size
    })
  }

  renderViews = () => {
    if (this.isNotTerminalType()) {
      return this.renderTerminals()
    }
    const notSplitVew = !this.canSplitView() || !this.props.tab.sshSftpSplitView
    const { pane } = this.props.tab
    const show1 = notSplitVew && pane === paneMap.terminal
    const show2 = notSplitVew && pane === paneMap.fileManager
    const direction = this.getSplitDirection()
    const layout = direction === 'leftRight' ? 'horizontal' : 'vertical'
    const [size1, size2] = this.state.splitSize
    const splitterProps = {
      orientation: layout,
      onResize: this.onSplitResize,
      onResizeEnd: this.onSplitResize,
      className: notSplitVew ? 'not-split-view' : '',
      style: {
        width: this.props.width + 'px',
        height: this.props.height + 'px'
      }
    }
    const paneProps = {
      min: '20%',
      max: '80%',
      style: {
        overflow: 'hidden'
      }
    }
    const s1 = show1
      ? '100%'
      : show2
        ? '0%'
        : size1 + '%'
    const s2 = show2
      ? '100%'
      : show1
        ? '0%'
        : size2 + '%'
    const paneProps1 = {
      ...paneProps,
      size: s1
    }
    const paneProps2 = {
      ...paneProps,
      size: s2
    }
    return (
      <Splitter {...splitterProps}>
        <SplitterPane {...paneProps1}>
          {this.renderTerminals()}
        </SplitterPane>
        <SplitterPane {...paneProps2}>
          {this.renderSftp()}
        </SplitterPane>
      </Splitter>
    )
  }

  render () {
    const { pane } = this.props.tab
    const cls = classnames(
      'term-sftp-box',
      pane,
      {
        'is-transporting': this.props.tab.isTransporting
      },
      {
        'disable-ssh': this.props.tab.enableSsh === false
      }
    )
    const divProps = {
      className: cls,
      onDragEnter: this.onDragEnter,
      onDragLeave: this.onDragLeave,
      onDrop: this.onDrop,
      onDragEnd: this.onDragEnd,
      onClick: this.handleClick
    }
    return (
      <div
        ref={this.domRef}
        {...divProps}
      >
        {this.renderControl()}
        {this.renderViews()}
      </div>
    )
  }
}
